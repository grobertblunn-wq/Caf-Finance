from pathlib import Path
import subprocess
import webview

ROOT = Path(__file__).resolve().parent
DASHBOARD_HTML = ROOT / "Spill_The_Beans_Finance_Management.html"
REBUILD_SCRIPT = ROOT / "98_Automation" / "Rebuild-Dashboard.ps1"


def needs_rebuild() -> bool:
    """Return True if the dashboard HTML is missing or older than any statement/payroll file."""
    if not DASHBOARD_HTML.exists():
        return True
    html_mtime = DASHBOARD_HTML.stat().st_mtime

    watch_globs = [
        ROOT.glob("20[0-9][0-9]-20[0-9][0-9]/*.xlsx"),
        (ROOT / "01_Bank_Statements" / "Business_19241641").rglob("*.pdf"),
        (ROOT / "WDB").rglob("*.xls*"),
        (ROOT / "WBD").rglob("*.xls*"),
        (ROOT / "04_Exports_and_Data").glob("Spill_The_Beans_Menu_Costing.csv"),
        (ROOT / "04_Exports_and_Data").glob("Spill_The_Beans_Company_Debt.csv"),
    ]
    for pattern in watch_globs:
        for path in pattern:
            if path.name.startswith("~$"):
                continue
            if path.stat().st_mtime > html_mtime:
                return True
    return False


def refresh_dashboard_if_needed() -> None:
    if REBUILD_SCRIPT.exists() and needs_rebuild():
        subprocess.run(
            [
                "powershell",
                "-ExecutionPolicy",
                "Bypass",
                "-File",
                str(REBUILD_SCRIPT),
                "-RootDir",
                str(ROOT),
            ],
            check=False,
        )


def main() -> None:
    refresh_dashboard_if_needed()
    webview.create_window(
        "Spill The Beans — Finance Suite",
        str(DASHBOARD_HTML),
        width=1440,
        height=920,
    )
    webview.start()


if __name__ == "__main__":
    main()
