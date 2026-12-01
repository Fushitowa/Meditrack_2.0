"""MediTrack desktop control panel for local development services."""

from __future__ import annotations

import os
import queue
import shutil
import subprocess
import threading
import tkinter as tk
from dataclasses import dataclass
from pathlib import Path
from tkinter import messagebox, ttk


ROOT = Path(__file__).resolve().parent
FRONTEND = ROOT / "frontend"


@dataclass(frozen=True)
class Service:
    key: str
    title: str
    description: str
    start_label: str
    stop_label: str


SERVICES = (
    Service("database", "Database", "Local Supabase database and services", "Start database", "Stop database"),
    Service("backend", "Backend", "Supabase Edge Functions", "Start backend", "Stop backend"),
    Service("frontend", "Frontend", "Vite development server", "Start frontend", "Stop frontend"),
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


def docker_executable() -> str | None:
    """Find Docker on PATH or in the standard Docker Desktop install folder."""
    found = executable("docker")
    if found:
        return found
    if os.name == "nt":
        program_files = Path(os.environ.get("ProgramFiles", r"C:\Program Files"))
        bundled = program_files / "Docker" / "Docker" / "resources" / "bin" / "docker.exe"
        if bundled.is_file():
            return str(bundled)
    return None


class ControlPanel:
    def __init__(self, root: tk.Tk) -> None:
        self.root = root
        self.events: queue.Queue[tuple[str, str, object]] = queue.Queue()
        self.processes: dict[str, subprocess.Popen[str]] = {}
        self.states = {service.key: "Stopped" for service in SERVICES}
        self.status_vars: dict[str, tk.StringVar] = {}
        self.start_buttons: dict[str, ttk.Button] = {}
        self.stop_buttons: dict[str, ttk.Button] = {}

        root.title("MediTrack Control Panel")
        root.geometry("920x690")
        root.minsize(760, 580)
        root.configure(bg="#101a1c")
        root.protocol("WM_DELETE_WINDOW", self.close)

        self._configure_style()
        self._build_interface()
        self._refresh_tool_status()
        self._poll_events()

    def _configure_style(self) -> None:
        style = ttk.Style()
        style.theme_use("clam")
        style.configure("TFrame", background="#101a1c")
        style.configure("Card.TFrame", background="#192629")
        style.configure("TLabel", background="#101a1c", foreground="#e9f2ef", font=("Segoe UI", 10))
        style.configure("Muted.TLabel", background="#192629", foreground="#9cafaa", font=("Segoe UI", 9))
        style.configure("CardTitle.TLabel", background="#192629", foreground="#edf7f3", font=("Segoe UI Semibold", 15))
        style.configure("Header.TLabel", background="#101a1c", foreground="#f3faf7", font=("Segoe UI Semibold", 23))
        style.configure("Subhead.TLabel", background="#101a1c", foreground="#9cafaa", font=("Segoe UI", 10))
        style.configure("Status.TLabel", background="#192629", foreground="#9cafaa", font=("Segoe UI Semibold", 9))
        style.configure("Primary.TButton", background="#198b78", foreground="#ffffff", borderwidth=0, padding=(13, 9), font=("Segoe UI Semibold", 9))
        style.map("Primary.TButton", background=[("active", "#21a18a"), ("disabled", "#405653")])
        style.configure("Secondary.TButton", background="#26383a", foreground="#dce8e4", borderwidth=0, padding=(12, 9), font=("Segoe UI Semibold", 9))
        style.map("Secondary.TButton", background=[("active", "#34494a"), ("disabled", "#202c2d")])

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
        ttk.Button(toolbar, text="Stop all", style="Secondary.TButton", command=self.stop_all).pack(side="left", padx=(8, 0))
        self.tool_status = tk.StringVar(value="Checking local tools…")
        ttk.Label(toolbar, textvariable=self.tool_status, style="Subhead.TLabel").pack(side="right")

        cards = ttk.Frame(shell)
        cards.pack(fill="x")
        for service in SERVICES:
            card = ttk.Frame(cards, style="Card.TFrame", padding=(17, 15, 17, 15))
            card.pack(side="left", fill="both", expand=True, padx=(0 if service.key == "database" else 7, 0 if service.key == "frontend" else 7))
            title_row = ttk.Frame(card, style="Card.TFrame")
            title_row.pack(fill="x")
            ttk.Label(title_row, text=service.title, style="CardTitle.TLabel").pack(side="left")
            status = tk.StringVar(value="● Stopped")
            self.status_vars[service.key] = status
            status_style = f"Status.{service.key}.TLabel"
            ttk.Style().configure(status_style, background="#192629", foreground="#9cafaa", font=("Segoe UI Semibold", 9))
            ttk.Label(title_row, textvariable=status, style=status_style).pack(side="right")
            ttk.Label(card, text=service.description, style="Muted.TLabel").pack(anchor="w", pady=(5, 13))
            buttons = ttk.Frame(card, style="Card.TFrame")
            buttons.pack(fill="x")
            start = ttk.Button(buttons, text=service.start_label, style="Primary.TButton", command=lambda key=service.key: self.start_service(key))
            start.pack(side="left")
            stop = ttk.Button(buttons, text=service.stop_label, style="Secondary.TButton", command=lambda key=service.key: self.stop_service(key))
            stop.pack(side="left", padx=(7, 0))
            stop.configure(state="disabled")
            self.start_buttons[service.key] = start
            self.stop_buttons[service.key] = stop

        note = ttk.Label(
            shell,
            text="Backend runs the Supabase Edge Functions locally. Start the database first; Start all handles this order for you.",
            style="Subhead.TLabel",
            wraplength=850,
        )
        note.pack(anchor="w", pady=(13, 15))

        log_header = ttk.Frame(shell)
        log_header.pack(fill="x", pady=(0, 6))
        ttk.Label(log_header, text="Activity", style="CardTitle.TLabel").pack(side="left")
        ttk.Button(log_header, text="Clear", style="Secondary.TButton", command=self.clear_log).pack(side="right")

        log_frame = tk.Frame(shell, bg="#0b1214", highlightbackground="#26383a", highlightthickness=1)
        log_frame.pack(fill="both", expand=True)
        self.log = tk.Text(
            log_frame,
            bg="#0b1214",
            fg="#b9cbc5",
            insertbackground="#e9f2ef",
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
        self._append_log("Ready. Configure frontend/.env. Supabase CLI can run globally or through npx; Docker Desktop is needed for the local database.")

    def _refresh_tool_status(self) -> None:
        cli = executable("supabase")
        npx = executable("npx")
        docker = docker_executable()
        details = []
        if cli:
            details.append("Supabase CLI available")
        elif npx:
            details.append("Supabase CLI via npx")
        else:
            details.append("Missing Supabase CLI and npx")
        if docker:
            if self._docker_engine_running(docker):
                details.append("Docker engine ready")
            else:
                details.append("Docker Desktop installed; start it")
        else:
            details.append("Docker missing (local database unavailable)")
        if executable("npm") is None:
            details.append("npm missing")
        self.tool_status.set(" · ".join(details))

    @staticmethod
    def _docker_engine_running(docker: str) -> bool:
        try:
            result = subprocess.run(
                [docker, "info", "--format", "{{.ServerVersion}}"],
                capture_output=True,
                text=True,
                timeout=4,
                check=False,
            )
            return result.returncode == 0
        except (OSError, subprocess.TimeoutExpired):
            return False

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
        color = "#78d6b3" if state in ("Running", "Running (Docker)") else "#e6bd71" if state in ("Starting…", "Stopping…") else "#9cafaa"
        self.status_vars[key].set(f"● {state}")
        ttk.Style().configure(f"Status.{key}.TLabel", foreground=color)
        self.stop_buttons[key].configure(state="normal" if state.startswith("Running") else "disabled")
        self.start_buttons[key].configure(state="disabled" if state != "Stopped" else "normal")

    def _command(self, key: str, action: str) -> tuple[list[str] | str, Path, bool]:
        if key == "database":
            cli_action = "start" if action == "start" else "stop"
            cli_command, use_shell = self._supabase_command(cli_action)
            return cli_command, ROOT, use_shell
        if key == "backend":
            cli_command, use_shell = self._supabase_command("functions", "serve")
            return cli_command, ROOT, use_shell
        npm = executable("npm")
        if not npm:
            raise RuntimeError("npm was not found on PATH.")
        if os.name == "nt" and npm.lower().endswith((".cmd", ".bat")):
            return f'"{npm}" run dev -- --host 127.0.0.1', FRONTEND, True
        return [npm, "run", "dev", "--", "--host", "127.0.0.1"], FRONTEND, False

    @staticmethod
    def _runtime_environment() -> dict[str, str]:
        environment = os.environ.copy()
        docker = docker_executable()
        if docker:
            docker_folder = str(Path(docker).parent)
            current_path = environment.get("PATH", "")
            if docker_folder.lower() not in current_path.lower():
                environment["PATH"] = docker_folder + os.pathsep + current_path
        return environment

    @staticmethod
    def _supabase_command(*arguments: str) -> tuple[list[str] | str, bool]:
        cli = executable("supabase")
        if cli:
            return [cli, *arguments], False

        npx = executable("npx")
        if not npx:
            raise RuntimeError(
                "Supabase CLI was not found on PATH, and npx is unavailable. "
                "Install the Supabase CLI or Node.js/npm."
            )

        command = [npx, "--yes", "supabase@latest", *arguments]
        if os.name == "nt" and npx.lower().endswith((".cmd", ".bat")):
            return subprocess.list2cmdline(command), True
        return command, False

    def start_service(self, key: str) -> None:
        if self.states[key] != "Stopped":
            return
        if key == "backend" and self.states["database"] not in ("Running", "Running (Docker)"):
            docker = docker_executable()
            if not docker:
                messagebox.showinfo(
                    "Docker Desktop required",
                    "Install Docker Desktop to run the local Supabase database and backend functions.",
                )
            elif not self._docker_engine_running(docker):
                messagebox.showinfo(
                    "Start Docker Desktop",
                    "Open Docker Desktop and wait for its engine to start, then start the local database before the backend.",
                )
            else:
                messagebox.showinfo(
                    "Start database first",
                    "Start the local Supabase database before starting the backend functions.",
                )
            return
        try:
            command, cwd, use_shell = self._command(key, "start")
        except RuntimeError as exc:
            messagebox.showerror("Cannot start service", str(exc))
            return
        self._set_state(key, "Starting…")
        self._append_log(f"[{key}] Starting: {self._display_command(command)}")
        environment = self._runtime_environment()
        if key == "database":
            threading.Thread(target=self._run_database_start, args=(command, cwd, use_shell, environment), daemon=True).start()
            return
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
                env=environment,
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

    def _run_database_start(
        self,
        command: list[str] | str,
        cwd: Path,
        use_shell: bool,
        environment: dict[str, str],
    ) -> None:
        try:
            result = subprocess.run(
                command,
                cwd=cwd,
                shell=use_shell,
                env=environment,
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=900,
            )
            for line in (result.stdout + "\n" + result.stderr).splitlines():
                if line.strip():
                    self.events.put(("log", "database", line))
            self.events.put(("database_start_done", "database", result.returncode))
        except (OSError, subprocess.TimeoutExpired) as exc:
            self.events.put(("log", "database", str(exc)))
            self.events.put(("database_start_done", "database", 1))

    def stop_service(self, key: str) -> None:
        state = self.states[key]
        if state == "Stopped" or state == "Stopping…":
            return
        self._set_state(key, "Stopping…")
        if key == "database":
            try:
                command, cwd, use_shell = self._command(key, "stop")
            except RuntimeError as exc:
                self._append_log(f"[database] {exc}")
                self._set_state(key, "Running (Docker)")
                return
            environment = self._runtime_environment()
            threading.Thread(target=self._run_database_stop, args=(command, cwd, use_shell, environment), daemon=True).start()
            return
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

    def _run_database_stop(
        self,
        command: list[str] | str,
        cwd: Path,
        use_shell: bool,
        environment: dict[str, str],
    ) -> None:
        try:
            result = subprocess.run(
                command,
                cwd=cwd,
                shell=use_shell,
                env=environment,
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=300,
            )
            for line in (result.stdout + "\n" + result.stderr).splitlines():
                if line.strip():
                    self.events.put(("log", "database", line))
            self.events.put(("database_stop_done", "database", result.returncode))
        except (OSError, subprocess.TimeoutExpired) as exc:
            self.events.put(("log", "database", str(exc)))
            self.events.put(("database_stop_done", "database", 1))

    def start_all(self) -> None:
        if self.states["database"] == "Stopped":
            self._start_all_after_database = True
            self.start_service("database")
        else:
            self.start_service("frontend")
            self.start_service("backend")

    def stop_all(self) -> None:
        for key in ("backend", "frontend", "database"):
            if self.states[key] != "Stopped":
                self.stop_service(key)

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
            elif event == "database_start_done":
                if value == 0:
                    self._set_state("database", "Running (Docker)")
                    self._append_log("[database] Local Supabase stack is running.")
                    if getattr(self, "_start_all_after_database", False):
                        self._start_all_after_database = False
                        self.start_service("backend")
                        self.start_service("frontend")
                else:
                    self._set_state("database", "Stopped")
                    self._append_log("[database] Failed to start. Check Docker Desktop and the Supabase CLI output above.")
                    self._start_all_after_database = False
            elif event == "database_stop_done":
                if value == 0:
                    self._set_state("database", "Stopped")
                    self._append_log("[database] Local Supabase stack stopped.")
                else:
                    self._set_state("database", "Running (Docker)")
                    self._append_log("[database] Stop failed; the local stack may still be running.")
        self.root.after(100, self._poll_events)

    def close(self) -> None:
        active = [key for key, state in self.states.items() if state.startswith("Running") or state == "Starting…"]
        if active and not messagebox.askyesno(
            "Close control panel?",
            "Frontend and backend processes will stop. The Docker database will keep running. Close anyway?",
        ):
            return
        for key in ("frontend", "backend"):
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
