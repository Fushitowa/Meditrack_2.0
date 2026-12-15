"""MediTrack desktop control panel for local development services."""

from __future__ import annotations

import os
import queue
import shutil
import subprocess
import threading
import tkinter as tk
import urllib.error
import urllib.request
import webbrowser
from dataclasses import dataclass
from pathlib import Path
from tkinter import messagebox, ttk


ROOT = Path(__file__).resolve().parent
FRONTEND = ROOT / "frontend"
PATIENT_PORTAL = ROOT / "patient-portal"


@dataclass(frozen=True)
class Service:
    key: str
    title: str
    description: str
    start_label: str
    stop_label: str | None


SERVICES = (
    Service("database", "Database", "Hosted Supabase PostgreSQL database", "Open database", None),
    Service("backend", "Backend", "Hosted Supabase Edge Functions", "Open functions", None),
    Service("frontend", "Frontend", "Vite development server", "Start frontend", "Stop frontend"),
    Service("patient", "Patient portal", "Public appointment app on port 5174", "Start patient portal", "Stop patient portal"),
)


def executable(name: str) -> str | None:
    """Find a command, including Windows executable and batch-file variants."""
    candidates = [name]
    if os.name == "nt":
        candidates.extend((f"{name}.exe", f"{name}.cmd", f"{name}.bat"))
    for candidate in candidates:
        found = shutil.which(candidate)
        if found:
            return found
    return None


def frontend_supabase_settings() -> tuple[str | None, str | None]:
    """Read the URL and publishable key without displaying their values."""
    env_file = FRONTEND / ".env"
    if not env_file.is_file():
        return None, None
    values: dict[str, str] = {}
    for line in env_file.read_text(encoding="utf-8").splitlines():
        if "=" not in line or line.lstrip().startswith("#"):
            continue
        name, value = line.split("=", 1)
        values[name.strip()] = value.strip().strip('"').strip("'")
    return values.get("VITE_SUPABASE_URL"), (
        values.get("VITE_SUPABASE_PUBLISHABLE_KEY")
        or values.get("VITE_SUPABASE_ANON_KEY")
    )


SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY = frontend_supabase_settings()


def configured_project_ref() -> str | None:
    """Read the linked project ref, falling back to the frontend project URL."""
    linked_ref = ROOT / "supabase" / ".temp" / "project-ref"
    if linked_ref.is_file():
        value = linked_ref.read_text(encoding="utf-8").strip()
        if value:
            return value

    if SUPABASE_URL:
        host = SUPABASE_URL.strip().split("//")[-1].split(".", 1)[0]
        return host or None
    return None


PROJECT_REF = configured_project_ref()


class ControlPanel:
    def __init__(self, root: tk.Tk) -> None:
        self.root = root
        self.events: queue.Queue[tuple[str, str, object]] = queue.Queue()
        self.processes: dict[str, subprocess.Popen[str]] = {}
        self.states = {
            "database": "Not checked" if PROJECT_REF else "Not configured",
            "backend": "Not checked" if PROJECT_REF else "Not configured",
            "frontend": "Stopped",
            "patient": "Stopped",
        }
        self.status_vars: dict[str, tk.StringVar] = {}
        self.start_buttons: dict[str, ttk.Button] = {}
        self.stop_buttons: dict[str, ttk.Button] = {}
        self.hosted_check_running = False

        root.title("MediTrack Control Panel")
        root.geometry("920x690")
        root.minsize(760, 580)
        root.configure(bg="#050809")
        root.protocol("WM_DELETE_WINDOW", self.close)

        self._configure_style()
        self._build_interface()
        self._refresh_tool_status()
        self._poll_events()

    def _configure_style(self) -> None:
        style = ttk.Style()
        style.theme_use("clam")
        style.configure("TFrame", background="#050809")
        style.configure("Card.TFrame", background="#0b1112")
        style.configure("TLabel", background="#050809", foreground="#edf5f2", font=("Segoe UI", 10))
        style.configure("Muted.TLabel", background="#0b1112", foreground="#91a29d", font=("Segoe UI", 9))
        style.configure("CardTitle.TLabel", background="#0b1112", foreground="#f1f7f4", font=("Segoe UI Semibold", 15))
        style.configure("Header.TLabel", background="#050809", foreground="#f5faf8", font=("Segoe UI Semibold", 23))
        style.configure("Subhead.TLabel", background="#050809", foreground="#91a29d", font=("Segoe UI", 10))
        style.configure("Status.TLabel", background="#0b1112", foreground="#91a29d", font=("Segoe UI Semibold", 9))
        style.configure("Primary.TButton", background="#0d6556", foreground="#ffffff", borderwidth=0, padding=(13, 9), font=("Segoe UI Semibold", 9))
        style.map("Primary.TButton", background=[("active", "#117764"), ("disabled", "#263432")])
        style.configure("Secondary.TButton", background="#121a1b", foreground="#dce8e4", borderwidth=0, padding=(12, 9), font=("Segoe UI Semibold", 9))
        style.map("Secondary.TButton", background=[("active", "#1b2728"), ("disabled", "#0d1314")])

    def _build_interface(self) -> None:
        shell = ttk.Frame(self.root, padding=(28, 23, 28, 20))
        shell.pack(fill="both", expand=True)

        top = ttk.Frame(shell)
        top.pack(fill="x")
        ttk.Label(top, text="MediTrack", style="Header.TLabel").pack(anchor="w")
        ttk.Label(top, text="Local development control panel", style="Subhead.TLabel").pack(anchor="w", pady=(3, 0))

        toolbar = ttk.Frame(shell)
        toolbar.pack(fill="x", pady=(19, 13))
        ttk.Button(toolbar, text="Start all", style="Primary.TButton", command=self.start_all).pack(side="left")
        ttk.Button(toolbar, text="Stop frontends", style="Secondary.TButton", command=lambda: (self.stop_service("frontend"), self.stop_service("patient"))).pack(side="left", padx=(8, 0))
        self.tool_status = tk.StringVar(value="Checking local tools…")
        ttk.Label(toolbar, textvariable=self.tool_status, style="Subhead.TLabel").pack(side="right")

        cards = ttk.Frame(shell)
        cards.pack(fill="x")
        for service in SERVICES:
            card = ttk.Frame(cards, style="Card.TFrame", padding=(17, 15, 17, 15))
            card.pack(side="left", fill="both", expand=True, padx=(0 if service.key == "database" else 7, 0))
            title_row = ttk.Frame(card, style="Card.TFrame")
            title_row.pack(fill="x")
            ttk.Label(title_row, text=service.title, style="CardTitle.TLabel").pack(side="left")
            hosted = service.key in ("database", "backend")
            initial_state = self.states[service.key]
            status = tk.StringVar(value=f"● {initial_state}")
            self.status_vars[service.key] = status
            status_style = f"Status.{service.key}.TLabel"
            ttk.Style().configure(status_style, background="#0b1112", foreground="#91a29d", font=("Segoe UI Semibold", 9))
            ttk.Label(title_row, textvariable=status, style=status_style).pack(side="right")
            ttk.Label(card, text=service.description, style="Muted.TLabel").pack(anchor="w", pady=(5, 13))
            buttons = ttk.Frame(card, style="Card.TFrame")
            buttons.pack(fill="x")
            start = ttk.Button(buttons, text=service.start_label, style="Primary.TButton", command=lambda key=service.key: self.start_service(key))
            start.pack(side="left")
            self.start_buttons[service.key] = start
            if not hosted and service.stop_label:
                stop = ttk.Button(buttons, text=service.stop_label, style="Secondary.TButton", command=lambda key=service.key: self.stop_service(key))
                stop.pack(side="left", padx=(7, 0))
                stop.configure(state="disabled")
                self.stop_buttons[service.key] = stop

        self.start_buttons["database"].configure(state="normal" if PROJECT_REF else "disabled")
        self.start_buttons["backend"].configure(state="normal" if PROJECT_REF else "disabled")

        note = ttk.Label(
            shell,
            text="Start all checks hosted Supabase, then starts the staff portal on 5173 and public patient portal on 5174. Docker Desktop is not required.",
            style="Subhead.TLabel",
            wraplength=850,
        )
        note.pack(anchor="w", pady=(13, 15))

        log_header = ttk.Frame(shell)
        log_header.pack(fill="x", pady=(0, 6))
        ttk.Label(log_header, text="Activity", style="CardTitle.TLabel").pack(side="left")
        ttk.Button(log_header, text="Clear", style="Secondary.TButton", command=self.clear_log).pack(side="right")

        log_frame = tk.Frame(shell, bg="#020404", highlightbackground="#182222", highlightthickness=1)
        log_frame.pack(fill="both", expand=True)
        self.log = tk.Text(
            log_frame,
            bg="#020404",
            fg="#b9c9c3",
            insertbackground="#edf5f2",
            relief="flat",
            wrap="word",
            font=("Cascadia Mono", 9),
            padx=12,
            pady=10,
            state="disabled",
        )
        scrollbar = ttk.Scrollbar(log_frame, orient="vertical", command=self.log.yview)
        self.log.configure(yscrollcommand=scrollbar.set)
        self.log.pack(side="left", fill="both", expand=True)
        scrollbar.pack(side="right", fill="y")
        self._append_log("Ready. Hosted Supabase provides the database and backend; this panel runs the Vite frontend locally.")

    def _refresh_tool_status(self) -> None:
        if not SUPABASE_URL or not SUPABASE_PUBLISHABLE_KEY:
            self.tool_status.set("Supabase URL or publishable key missing in frontend/.env")
        elif executable("npm") is None:
            self.tool_status.set("Supabase hosted · npm missing")
        else:
            self.tool_status.set("Supabase hosted · npm available")

    def _append_log(self, line: str) -> None:
        self.log.configure(state="normal")
        self.log.insert("end", line.rstrip() + "\n")
        self.log.see("end")
        self.log.configure(state="disabled")

    def clear_log(self) -> None:
        self.log.configure(state="normal")
        self.log.delete("1.0", "end")
        self.log.configure(state="disabled")

    def _set_state(self, key: str, state: str) -> None:
        self.states[key] = state
        color = "#78d6b3" if state in ("Running", "Connected", "Deployed") else "#e6bd71" if state in ("Starting…", "Stopping…", "Checking…") else "#f08a8a" if state in ("Unavailable", "Check failed") else "#9cafaa"
        self.status_vars[key].set(f"● {state}")
        ttk.Style().configure(f"Status.{key}.TLabel", foreground=color)
        if key in self.stop_buttons:
            self.stop_buttons[key].configure(state="normal" if state.startswith("Running") else "disabled")
        if key in ("frontend", "patient"):
            self.start_buttons[key].configure(state="disabled" if state != "Stopped" else "normal")
        else:
            self.start_buttons[key].configure(state="normal" if PROJECT_REF else "disabled")

    def _command(self, key: str, action: str) -> tuple[list[str] | str, Path, bool]:
        npm = executable("npm")
        if not npm:
            raise RuntimeError("npm was not found on PATH.")
        cwd = PATIENT_PORTAL if key == "patient" else FRONTEND
        if os.name == "nt" and npm.lower().endswith((".cmd", ".bat")):
            return f'"{npm}" run dev -- --host 127.0.0.1', cwd, True
        return [npm, "run", "dev", "--", "--host", "127.0.0.1"], cwd, False

    def start_service(self, key: str) -> None:
        if key in ("database", "backend"):
            if not PROJECT_REF:
                messagebox.showerror("Supabase not configured", "Set VITE_SUPABASE_URL in frontend/.env to open the hosted project.")
                return
            section = "editor" if key == "database" else "functions"
            webbrowser.open(f"https://supabase.com/dashboard/project/{PROJECT_REF}/{section}")
            self._append_log(f"[{key}] Opened the hosted Supabase {key} dashboard.")
            return
        if self.states[key] != "Stopped":
            return
        try:
            command, cwd, use_shell = self._command(key, "start")
        except RuntimeError as exc:
            messagebox.showerror("Cannot start service", str(exc))
            return
        self._set_state(key, "Starting…")
        self._append_log(f"[{key}] Starting: {self._display_command(command)}")
        try:
            process = subprocess.Popen(
                command,
                cwd=cwd,
                shell=use_shell,
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                text=True,
                encoding="utf-8",
                errors="replace",
                bufsize=1,
                creationflags=subprocess.CREATE_NEW_PROCESS_GROUP if os.name == "nt" else 0,
            )
        except OSError as exc:
            self._set_state(key, "Stopped")
            self._append_log(f"[{key}] Could not start: {exc}")
            return
        self.processes[key] = process
        self._set_state(key, "Running")
        threading.Thread(target=self._read_process, args=(key, process), daemon=True).start()
        if key == "frontend":
            self._append_log("[frontend] Open http://127.0.0.1:5173 when Vite is ready.")
        if key == "patient":
            self._append_log("[patient] Open http://127.0.0.1:5174 when Vite is ready.")

    def start_all(self) -> None:
        """Check hosted Supabase services, then start the local frontend."""
        if self.hosted_check_running:
            return
        if not SUPABASE_URL or not SUPABASE_PUBLISHABLE_KEY:
            messagebox.showerror(
                "Supabase not configured",
                "Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in frontend/.env, then restart the control panel.",
            )
            return
        if not PROJECT_REF:
            messagebox.showerror("Supabase not configured", "The Supabase project reference could not be determined.")
            return
        self.hosted_check_running = True
        self._set_state("database", "Checking…")
        self._set_state("backend", "Checking…")
        self._append_log("[supabase] Checking hosted database and Edge Functions…")
        threading.Thread(target=self._check_hosted_services, daemon=True).start()

    def _check_hosted_services(self) -> None:
        headers = {
            "apikey": SUPABASE_PUBLISHABLE_KEY or "",
            "Authorization": f"Bearer {SUPABASE_PUBLISHABLE_KEY or ''}",
        }
        results: dict[str, tuple[bool, str]] = {}
        base_url = (SUPABASE_URL or "").rstrip("/")

        try:
            request = urllib.request.Request(
                f"{base_url}/rest/v1/profiles?select=id&limit=0",
                headers=headers,
                method="GET",
            )
            with urllib.request.urlopen(request, timeout=12) as response:
                if response.status == 200:
                    results["database"] = (True, "Connected")
                else:
                    results["database"] = (False, f"HTTP {response.status}")
        except urllib.error.HTTPError as exc:
            results["database"] = (False, f"HTTP {exc.code}")
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            results["database"] = (False, str(exc.reason if isinstance(exc, urllib.error.URLError) else exc))

        function_errors: list[str] = []
        for function_name in ("create-doctor", "complete-password-change", "list-public-doctors", "book-appointment"):
            try:
                request = urllib.request.Request(
                    f"{base_url}/functions/v1/{function_name}",
                    headers={"apikey": SUPABASE_PUBLISHABLE_KEY or ""},
                    method="GET",
                )
                with urllib.request.urlopen(request, timeout=12) as response:
                    status = response.status
            except urllib.error.HTTPError as exc:
                status = exc.code
            except (urllib.error.URLError, TimeoutError, OSError) as exc:
                function_errors.append(f"{function_name}: {exc.reason if isinstance(exc, urllib.error.URLError) else exc}")
                continue

            # The handlers return 405 to GET; the gateway may return 401 first
            # when it requires a signed-in user's JWT. Neither request mutates data.
            if status in (401, 405):
                continue
            if status == 404:
                function_errors.append(f"{function_name} is not deployed (HTTP 404)")
            else:
                function_errors.append(f"{function_name} returned HTTP {status}, expected 401 or 405")

        if function_errors:
            results["backend"] = (False, "; ".join(function_errors))
        else:
            results["backend"] = (True, "Deployed")
        self.events.put(("hosted_check_done", "supabase", results))

    @staticmethod
    def _display_command(command: list[str] | str) -> str:
        if isinstance(command, str):
            return command
        return subprocess.list2cmdline(command) if os.name == "nt" else " ".join(command)

    def _read_process(self, key: str, process: subprocess.Popen[str]) -> None:
        if process.stdout:
            for line in process.stdout:
                self.events.put(("log", key, line.rstrip()))
        return_code = process.wait()
        self.events.put(("process_exit", key, return_code))

    def stop_service(self, key: str) -> None:
        if key not in ("frontend", "patient"):
            return
        state = self.states[key]
        if state == "Stopped" or state == "Stopping…":
            return
        self._set_state(key, "Stopping…")
        process = self.processes.get(key)
        if process is None:
            self._set_state(key, "Stopped")
            return
        threading.Thread(target=self._terminate_process, args=(key, process), daemon=True).start()

    def _terminate_process(self, key: str, process: subprocess.Popen[str]) -> None:
        try:
            if os.name == "nt":
                subprocess.run(
                    ["taskkill", "/PID", str(process.pid), "/T", "/F"],
                    capture_output=True,
                    text=True,
                    timeout=10,
                    check=False,
                )
            else:
                process.terminate()
            process.wait(timeout=5)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait()
        except OSError as exc:
            self.events.put(("log", key, f"Could not stop cleanly: {exc}"))
        self.events.put(("process_exit", key, process.returncode if process.returncode is not None else 0))

    def _poll_events(self) -> None:
        while True:
            try:
                event, key, value = self.events.get_nowait()
            except queue.Empty:
                break
            if event == "log":
                self._append_log(f"[{key}] {value}")
            elif event == "process_exit":
                self.processes.pop(key, None)
                self._set_state(key, "Stopped")
                if value:
                    self._append_log(f"[{key}] Process exited with code {value}.")
                else:
                    self._append_log(f"[{key}] Stopped.")
            elif event == "hosted_check_done":
                self.hosted_check_running = False
                results = value
                if not isinstance(results, dict):
                    continue
                for service_key in ("database", "backend"):
                    ok, detail = results[service_key]
                    self._set_state(service_key, "Connected" if service_key == "database" and ok else "Deployed" if ok else "Unavailable")
                    if ok:
                        self._append_log(f"[{service_key}] Hosted Supabase service is ready.")
                    else:
                        self._append_log(f"[{service_key}] Check failed: {detail}")
                failures = [f"{key}: {detail}" for key, (ok, detail) in results.items() if not ok]
                if failures:
                    messagebox.showerror("Supabase check failed", "Could not start all services.\n\n" + "\n".join(failures))
                else:
                    self._append_log("[all] Hosted database and backend are ready; starting the frontend.")
                    self.start_service("frontend")
                    self.start_service("patient")
        self.root.after(100, self._poll_events)

    def close(self) -> None:
        active = [key for key, state in self.states.items() if state.startswith("Running") or state == "Starting…"]
        if active and not messagebox.askyesno(
            "Close control panel?",
            "The local frontend processes will stop. Hosted Supabase services will stay available. Close anyway?",
        ):
            return
        for key in ("frontend", "patient"):
            process = self.processes.get(key)
            if process and process.poll() is None:
                try:
                    if os.name == "nt":
                        subprocess.Popen(
                            ["taskkill", "/PID", str(process.pid), "/T", "/F"],
                            stdout=subprocess.DEVNULL,
                            stderr=subprocess.DEVNULL,
                        )
                    else:
                        process.terminate()
                except OSError:
                    pass
        self.root.destroy()


def main() -> None:
    root = tk.Tk()
    ControlPanel(root)
    root.mainloop()


if __name__ == "__main__":
    main()
