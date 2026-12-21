"""Flask application factory for Amazoe."""

from flask import Flask

from amazoe.routes import bp as amazoe_bp


def create_app() -> Flask:
    """Create and configure the Amazoe Flask application."""
    app = Flask(__name__, static_folder=None)
    app.register_blueprint(amazoe_bp)

    @app.after_request
    def add_cors_headers(response):
        response.headers["Access-Control-Allow-Origin"] = "*"
        response.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
        response.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization"
        return response

    return app
