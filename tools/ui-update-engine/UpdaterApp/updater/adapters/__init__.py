"""Project adapters: framework-specific knowledge, pluggable."""
from .base import ProjectAdapter, Command, get_adapter, all_adapters, detect_adapter
from .static_design import StaticDesignAdapter
from .react_vite import ReactViteAdapter

__all__ = [
    "ProjectAdapter", "Command", "get_adapter", "all_adapters",
    "detect_adapter", "StaticDesignAdapter", "ReactViteAdapter",
]
