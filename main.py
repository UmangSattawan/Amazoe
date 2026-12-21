"""Amazoe — Modular Hi-Res Lossless Music Studio entrypoint."""

import os

from amazoe.app import create_app

app = create_app()

if __name__ == "__main__":
    port = int(os.environ.get("PORT", os.environ.get("SERVER_PORT", "8080")))
    app.run(host="0.0.0.0", port=port, debug=False, threaded=True)
