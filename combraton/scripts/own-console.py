# For `check-npm-start.ts` on Windows, because Node cannot press Ctrl+C there. Runs the line that it is given in
# a console of its own, without a window, and presses Ctrl+C in it when a line comes in.
import ctypes
import subprocess
import sys
import threading

console = ctypes.WinDLL("kernel32", use_last_error=True)
# GitHub starts its steps with Ctrl+C switched off, and a program hands that on to all it starts.
console.SetConsoleCtrlHandler(None, 0)
child = subprocess.Popen(
    sys.argv[1], shell=True, stdin=subprocess.DEVNULL, creationflags=subprocess.CREATE_NO_WINDOW
)


def press_when_told():
    if not sys.stdin.readline():
        return
    console.FreeConsole()
    joined = console.AttachConsole(child.pid)
    # This program is in that console now too, and must live on.
    console.SetConsoleCtrlHandler(None, 1)
    if not joined or not console.GenerateConsoleCtrlEvent(0, 0):
        print("Ctrl+C could not be pressed:", ctypes.get_last_error(), flush=True)


threading.Thread(target=press_when_told, daemon=True).start()
sys.exit(child.wait())
