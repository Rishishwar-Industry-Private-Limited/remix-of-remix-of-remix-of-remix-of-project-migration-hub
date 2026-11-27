"""Reject damaged structure exports before they can become executable setup SQL."""


def assert_unredacted(value, section="catalog"):
    if isinstance(value, str):
        if "[REDACTED]" in value:
            raise ValueError(f"Incomplete structure export in {section}; fetch the original definition again")
    elif isinstance(value, dict):
        for key, item in value.items():
            assert_unredacted(item, f"{section}.{key}")
    elif isinstance(value, list):
        for index, item in enumerate(value):
            assert_unredacted(item, f"{section}[{index}]")