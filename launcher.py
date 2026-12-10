#!/usr/bin/env python3
"""Glyphward - local launcher.

Double-click run-game.bat (not this file). It starts the game server on this
machine, opens the browser at the right address, and keeps the window open
while you play. Closing the window stops the server.
"""
from __future__ import annotations

import os
import socket
import sys
import threading
import time
import traceback
import urllib.request
import webbrowser

HERE = os.path.dirname(os.path.abspath(__file__))
GAME_DIR = os.path.join(HERE, "game")
PORT_FILE = os.path.join(HERE, "port.txt")
LOG_FILE = os.path.join(HERE, "last-run.log")
HOST = "127.0.0.1"
FIRST_PORT = 8000
PORT_TRIES = 25


def log(message):
    print(message, flush=True)
    try:
        with open(LOG_FILE, "a", encoding="utf-8") as handle:
            handle.write(time.strftime("[%Y-%m-%d %H:%M:%S] ") + message + "\n")
    except OSError:
        pass


def url_for(port):
    return "http://%s:%d/" % (HOST, port)


def port_is_free(port):
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    sock.settimeout(0.4)
    try:
        return sock.connect_ex((HOST, port)) != 0
    finally:
        sock.close()


def glyphward_answers(port):
    """True when this port is already serving Glyphward (and not some other program)."""
    try:
        with urllib.request.urlopen(url_for(port) + "api/config/", timeout=2.0) as response:
            body = response.read(65536).decode("utf-8", "replace")
        return response.status == 200 and '"puzzles"' in body
    except Exception:
        return False


def read_previous_port():
    try:
        with open(PORT_FILE, encoding="utf-8") as handle:
            return int(handle.read().strip())
    except (OSError, ValueError):
        return None


def choose_port():
    for port in range(FIRST_PORT, FIRST_PORT + PORT_TRIES):
        if port_is_free(port):
            return port
    return None


def open_browser_when_ready(port):
    url = url_for(port)
    for _ in range(240):
        if glyphward_answers(port):
            log("Opening the game: " + url)
            try:
                webbrowser.open(url)
            except Exception:
                log("Open this address in your browser yourself: " + url)
            return
        time.sleep(0.5)
    log("The server did not answer in time. Open this address yourself: " + url)


def main():
    previous = read_previous_port()
    if previous and glyphward_answers(previous):
        url = url_for(previous)
        log("Glyphward is already running: " + url)
        log("Opening it in your browser. This window closes by itself.")
        try:
            webbrowser.open(url)
        except Exception:
            pass
        time.sleep(3)
        return 0

    port = choose_port()
    if port is None:
        log("Ports %d to %d are all busy. Close the program using them and start again."
            % (FIRST_PORT, FIRST_PORT + PORT_TRIES - 1))
        return 1

    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
    os.environ["PYTHONUTF8"] = "1"
    sys.path.insert(0, GAME_DIR)
    try:
        import django
        from django.core.management import call_command
        django.setup()
    except Exception:
        log("The bundled Django could not be loaded, so this package is incomplete:")
        log(traceback.format_exc(limit=3))
        return 1

    log("Glyphward - Django " + django.get_version())
    log("Preparing the game database (the first run takes a few seconds)...")
    try:
        call_command("migrate", interactive=False, verbosity=0)
    except Exception:
        log("The database could not be prepared:")
        log(traceback.format_exc(limit=4))
        return 1

    with open(PORT_FILE, "w", encoding="utf-8") as handle:
        handle.write(str(port))

    threading.Thread(target=open_browser_when_ready, args=(port,), daemon=True).start()
    log("Serving the game on " + url_for(port))
    log("Leave this window open while you play. Close it to stop the game.")
    try:
        call_command("runserver", "%s:%d" % (HOST, port), use_reloader=False, skip_checks=True)
    except KeyboardInterrupt:
        pass
    finally:
        try:
            os.remove(PORT_FILE)
        except OSError:
            pass
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception:
        log("Something went wrong:")
        log(traceback.format_exc())
        try:
            input("Press Enter to close this window...")
        except EOFError:
            pass
        sys.exit(1)
