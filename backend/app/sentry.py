from typing import Any

import sentry_sdk

from app.settings import Settings


def init_sentry(settings: Settings, **options: Any) -> None:
    """Report errors to GlitchTip. Without a DSN nothing is initialized and nothing is sent."""
    if not settings.sentry_dsn:
        return
    sentry_sdk.init(
        dsn=settings.sentry_dsn,
        release=settings.version,
        # The SDK collects everything by default, so each category is switched off: request bodies, cookies,
        # headers and query strings can carry health values and tokens, and so can local variables in a traceback.
        data_collection={
            "user_info": False,
            "cookies": {"mode": "off"},
            "http_headers": {"request": {"mode": "off"}},
            "http_bodies": [],
            "url_query_params": {"mode": "off"},
            "database_query_data": False,
            "stack_frame_variables": False,
        },
        **options,
    )
