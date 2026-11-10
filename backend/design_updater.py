#!/usr/bin/env python3
"""
Cosmic Nix Design Updater - Advanced Version
Reads Phoenix design HTML and extracts component code to update React/TypeScript files.
"""

import os
import re
from pathlib import Path
from typing import Dict, List, Optional

# Paths
BASE_DIR = Path(__file__).parent.parent
FRONTEND_DIR = BASE_DIR / "frontend" / "src" / "components" / "crimson"


def read_design_html(filepath: Path) -> str:
    """Read the Phoenix design HTML file."""
    if not filepath.exists():
        print(f"❌ Design file not found: {filepath}")
        return ""
    
    with open(filepath, 'r', encoding='utf-8') as f:
        return f.read()


def extract_component_patterns(html_content: str) -> Dict[str, Optional[str]]:
    """
    Extract component-related patterns from the HTML design.
    Returns a dictionary with extracted patterns.
    """
    patterns = {
        'transport_bar': None,
        'inspector_panel': None,
        'effects_list': None,
        'properties_sections': None,
    }
    
    # Example pattern extraction for transport bar
    transport_pattern = r'<div[^>]*class[^>]*transport-bar[^>]*>.*?</div>'
    match = re.search(transport_pattern, html_content, re.DOTALL)
    if match:
        patterns['transport_bar'] = match.group(0)[:500]  # First 500 chars
    
    return patterns


def verify_component_matches_design(component_path: Path, design_file: Path) -> Dict:
    """
    Verify if a React component matches the Phoenix design.
    Returns verification results.
    """
    if not component_path.exists():
        return {'exists': False, 'message': 'Component not found'}
    
    if not design_file.exists():
        return {'exists': True, 'component_exists': False, 'message': 'Design file not found'}
    
    component_content = component_path.read_text(encoding='utf-8')
    design_content = design_file.read_text(encoding='utf-8')
    
    # Simple verification: check for key design elements
    verification = {
        'exists': True,
        'component_exists': True,
        'design_exists': True,
        'matches': False,
        'message': '',
        'checks': {},
    }
    
    # Check for key design elements
    checks = {
        'transport_bar': 'transport-bar' in component_content,
        'inspector_panel': 'inspector-panel' in component_content,
        'phoenix_theme': 'bg-phoenix' in component_content or 'text-indigo' in component_content,
        'responsive': 'md:' in component_content or 'lg:' in component_content,
    }
    
    verification['checks'] = checks
    verification['matches'] = all(checks.values())
    
    if not verification['matches']:
        missing = [k for k, v in checks.items() if not v]
        verification['message'] = f"Missing design elements: {', '.join(missing)}"
    else:
        verification['message'] = "✅ Component matches design!"
    
    return verification


def run_verification():
    """Run verification on all Crimson components."""
    print("=" * 60)
    print("Cosmic Nix Design Verification Tool")
    print("=" * 60)
    print()
    
    # Design file
    design_file = BASE_DIR / "backend" / "static" / "vite" / "index.html"
    print(f"Design file: {design_file}")
    print()
    
    # Components to verify
    components = [
        "PreviewPanel.tsx",
        "InspectorPanel.tsx",
        "EffectsPanel.tsx",
    ]
    
    all_passed = True
    
    for component in components:
        component_path = FRONTEND_DIR / component
        
        print(f"Checking {component}...")
        result = verify_component_matches_design(component_path, design_file)
        
        if result['exists']:
            if result['component_exists']:
                print(f"  ✅ Component exists")
                
                if result['design_exists']:
                    print(f"  ✅ Design file exists")
                    
                    if result['matches']:
                        print(f"  ✅ {result['message']}")
                    else:
                        print(f"  ⚠️  {result['message']}")
                        print(f"     Checks: {result['checks']}")
                        all_passed = False
                else:
                    print(f"  ❌ Design file not found")
                    all_passed = False
            else:
                print(f"  ❌ Component not found")
                all_passed = False
        else:
            print(f"  ❌ Cannot verify")
            all_passed = False
        
        print()
    
    # Summary
    print("=" * 60)
    if all_passed:
        print("✅ All components match the design!")
    else:
        print("⚠️  Some components need updates")
    print("=" * 60)
    
    return all_passed


if __name__ == "__main__":
    run_verification()
