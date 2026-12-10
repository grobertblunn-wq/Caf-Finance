from datetime import datetime, timezone
import importlib.util
import json
import os
from pathlib import Path
import re
import subprocess
import time
from typing import Any
import urllib.error
import urllib.parse
import urllib.request
import webview

ROOT = Path(__file__).resolve().parent
DASHBOARD_HTML = ROOT / "Spill_The_Beans_Finance_Management.html"
REBUILD_SCRIPT = ROOT / "98_Automation" / "Rebuild-Dashboard.ps1"
DOUBLE_ENTRY_ENGINE = ROOT / "98_Automation" / "DoubleEntryEngine.ps1"
TEMPLATE_HTML = ROOT / "98_Automation" / "dashboard_template.html"
COOKSAFE_PDF = ROOT / "CookSafe_Manual_Complete_September_2021.pdf"
BOOKKEEPING_ADJ_FILE = ROOT / "04_Exports_and_Data" / "double_entry_adjustments.json"

GOOGLE_WDB_CONFIG_FILE = ROOT / "98_Automation" / "google_wdb_config.json"
GOOGLE_WDB_SYNC_FILE = ROOT / "WDB" / "google_wdb_sync.json"
GOOGLE_WDB_SCRIPT_FILE = ROOT / "98_Automation" / "Google_WDB_Dashboard_Feed.gs"
GOOGLE_WDB_GUIDE_FILE = ROOT / "98_Automation" / "README_Google_WDB_Sync.md"

HS_DIR = ROOT / "05_Health_and_Safety"
HS_STATE_FILE = HS_DIR / "hs_state.json"
ACCESS_STATE_FILE = HS_DIR / "access_profiles.json"
HS_EXPORTS_DIR = HS_DIR / "exports"
HANDBOOK_GENERATOR_FILE = HS_DIR / "handbook_generator.py"


def _load_handbook_module():
    if not HANDBOOK_GENERATOR_FILE.exists():
        return None
    spec = importlib.util.spec_from_file_location("stb_handbook_generator", str(HANDBOOK_GENERATOR_FILE))
    if not spec or not spec.loader:
        return None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def _atomic_write_text(target: Path, text: str) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    tmp = target.with_suffix(target.suffix + ".tmp")
    tmp.write_text(text, encoding="utf-8")
    tmp.replace(target)


def _safe_filename(name: str, default: str = "training_manual.html") -> str:
    cleaned = re.sub(r"[^A-Za-z0-9._-]+", "_", (name or "").strip()).strip("._")
    if not cleaned:
        return default
    if not cleaned.lower().endswith(".html"):
        cleaned += ".html"
    return cleaned


def _default_google_wdb_config() -> dict[str, Any]:
    return {
        "feed_url": "",
        "api_key": "",
        "auto_sync_on_launch": True,
        "last_sync_at": "",
        "last_sync_status": "",
        "last_sync_weeks": 0,
        "folder_name": "",
    }


def _load_google_wdb_config() -> dict[str, Any]:
    cfg = _default_google_wdb_config()
    if GOOGLE_WDB_CONFIG_FILE.exists():
        try:
            loaded = json.loads(GOOGLE_WDB_CONFIG_FILE.read_text(encoding="utf-8"))
            if isinstance(loaded, dict):
                cfg.update(loaded)
        except Exception:
            pass
    return cfg


def _save_google_wdb_config(cfg: dict[str, Any]) -> dict[str, Any]:
    merged = _default_google_wdb_config()
    merged.update({k: v for k, v in (cfg or {}).items() if k in merged})
    merged["feed_url"] = str(merged.get("feed_url") or "").strip()
    merged["api_key"] = str(merged.get("api_key") or "").strip()
    merged["auto_sync_on_launch"] = bool(merged.get("auto_sync_on_launch", True))
    _atomic_write_text(GOOGLE_WDB_CONFIG_FILE, json.dumps(merged, indent=2, ensure_ascii=False))
    return merged


def _build_feed_request_url(feed_url: str, api_key: str) -> str:
    parsed = urllib.parse.urlsplit(feed_url.strip())
    if parsed.scheme not in ("https", "http") or not parsed.netloc:
        raise ValueError("Invalid Google Apps Script Web App URL.")
    q = dict(urllib.parse.parse_qsl(parsed.query, keep_blank_values=True))
    if api_key:
        q["key"] = api_key.strip()
    new_query = urllib.parse.urlencode(q)
    return urllib.parse.urlunsplit((parsed.scheme, parsed.netloc, parsed.path, new_query, parsed.fragment))


def _fetch_and_save_google_wdb(feed_url: str, api_key: str, timeout: int = 25) -> dict[str, Any]:
    cfg = _load_google_wdb_config()
    url = (feed_url or cfg.get("feed_url") or "").strip()
    key = (api_key if api_key is not None else cfg.get("api_key") or "").strip()
    if not url:
        return {"ok": False, "error": "Google WDB Web App URL is not configured yet."}
    if not key:
        return {"ok": False, "error": "API Key is required to authenticate with your Google WDB feed."}

    req_url = _build_feed_request_url(url, key)
    req = urllib.request.Request(
        req_url,
        headers={
            "User-Agent": "SpillTheBeans-Dashboard/2.0",
            "Accept": "application/json",
        },
    )
    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw_bytes = resp.read()
            text = raw_bytes.decode("utf-8", errors="replace").strip()
    except urllib.error.HTTPError as exc:
        msg = f"HTTP {exc.code}: {exc.reason}"
        cfg["last_sync_status"] = f"Error: {msg}"
        _save_google_wdb_config(cfg)
        return {"ok": False, "error": msg}
    except Exception as exc:
        msg = str(exc)
        cfg["last_sync_status"] = f"Error: {msg}"
        _save_google_wdb_config(cfg)
        return {"ok": False, "error": msg}

    try:
        data = json.loads(text)
    except Exception:
        snippet = text[:160].replace("\n", " ")
        msg = (
            "Feed did not return valid JSON. Confirm your Web App is deployed with "
            f"'Who has access: Anyone' and URL ends in /exec. (Preview: {snippet})"
        )
        cfg["last_sync_status"] = f"Error: {msg}"
        _save_google_wdb_config(cfg)
        return {"ok": False, "error": msg}

    if not isinstance(data, dict) or not data.get("ok"):
        msg = str((data or {}).get("error") or "Google WDB feed reported an error.")
        cfg["last_sync_status"] = f"Error: {msg}"
        _save_google_wdb_config(cfg)
        return {"ok": False, "error": msg}

    weeks = data.get("weeks") or []
    if not isinstance(weeks, list):
        return {"ok": False, "error": "Malformed feed response: 'weeks' is not a list."}

    data["localSyncedAt"] = now_iso
    _atomic_write_text(GOOGLE_WDB_SYNC_FILE, json.dumps(data, indent=2, ensure_ascii=False))

    stores = sorted({str(w.get("store") or "Battlefield") for w in weeks if isinstance(w, dict)})
    cfg["feed_url"] = url
    cfg["api_key"] = key
    cfg["last_sync_at"] = now_iso
    cfg["last_sync_weeks"] = len(weeks)
    cfg["folder_name"] = str(data.get("folderName") or "")
    cfg["last_sync_status"] = f"OK ({len(weeks)} weeks synced)"
    _save_google_wdb_config(cfg)

    return {
        "ok": True,
        "weeks_count": len(weeks),
        "skipped_count": int(data.get("skippedCount") or 0),
        "stores": stores,
        "folder_name": cfg["folder_name"],
        "synced_at": now_iso,
        "sync_file": str(GOOGLE_WDB_SYNC_FILE),
    }


def _run_rebuild_dashboard() -> tuple[bool, str]:
    if not REBUILD_SCRIPT.exists():
        return False, f"Rebuild script not found: {REBUILD_SCRIPT}"
    proc = subprocess.run(
        [
            "powershell",
            "-ExecutionPolicy",
            "Bypass",
            "-File",
            str(REBUILD_SCRIPT),
            "-RootDir",
            str(ROOT),
        ],
        capture_output=True,
        text=True,
        check=False,
    )
    if proc.returncode != 0:
        err = (proc.stderr or proc.stdout or f"Exit code {proc.returncode}").strip()
        return False, err
    return True, (proc.stdout or "").strip()


class AppAPI:
    """Bridge exposed to the dashboard via window.pywebview.api."""

    def get_app_info(self) -> dict[str, Any]:
        return {
            "desktop_api": True,
            "cooksafe_exists": COOKSAFE_PDF.exists(),
            "cooksafe_name": COOKSAFE_PDF.name,
            "hs_dir": str(HS_DIR),
            "exports_dir": str(HS_EXPORTS_DIR),
        }

    def load_hs_state(self) -> dict[str, Any] | None:
        if not HS_STATE_FILE.exists():
            return None
        try:
            return json.loads(HS_STATE_FILE.read_text(encoding="utf-8"))
        except Exception:
            return None

    def save_hs_state(self, payload: Any) -> dict[str, Any]:
        try:
            text = payload if isinstance(payload, str) else json.dumps(payload, indent=2, ensure_ascii=False)
            _atomic_write_text(HS_STATE_FILE, text)
            return {"ok": True, "path": str(HS_STATE_FILE)}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def load_access_state(self) -> dict[str, Any] | None:
        if not ACCESS_STATE_FILE.exists():
            return None
        try:
            return json.loads(ACCESS_STATE_FILE.read_text(encoding="utf-8"))
        except Exception:
            return None

    def save_access_state(self, payload: Any) -> dict[str, Any]:
        try:
            text = payload if isinstance(payload, str) else json.dumps(payload, indent=2, ensure_ascii=False)
            _atomic_write_text(ACCESS_STATE_FILE, text)
            return {"ok": True, "path": str(ACCESS_STATE_FILE)}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def load_bookkeeping_state(self) -> dict[str, Any] | None:
        if not BOOKKEEPING_ADJ_FILE.exists():
            return None
        try:
            return json.loads(BOOKKEEPING_ADJ_FILE.read_text(encoding="utf-8"))
        except Exception:
            return None

    def save_bookkeeping_state(self, payload: Any) -> dict[str, Any]:
        try:
            parsed = json.loads(payload) if isinstance(payload, str) else payload
            if not isinstance(parsed, dict):
                return {"ok": False, "error": "Invalid bookkeeping state payload."}
            entries = parsed.get("entries") or []
            if not isinstance(entries, list):
                return {"ok": False, "error": "Entries must be a list."}
            # Server-side double-entry enforcement: every manual journal MUST balance to the exact penny
            for idx, je in enumerate(entries):
                lines = (je or {}).get("lines") or []
                dr_p = sum(int(round(float(ln.get("dr") or 0) * 100)) for ln in lines)
                cr_p = sum(int(round(float(ln.get("cr") or 0) * 100)) for ln in lines)
                if dr_p != cr_p or dr_p <= 0:
                    return {
                        "ok": False,
                        "error": f"Unbalanced manual journal entry #{idx + 1} ({je.get('id', 'NEW')}): DR={dr_p/100:.2f} vs CR={cr_p/100:.2f}",
                    }
            text = json.dumps(parsed, indent=2, ensure_ascii=False)
            _atomic_write_text(BOOKKEEPING_ADJ_FILE, text)
            return {"ok": True, "path": str(BOOKKEEPING_ADJ_FILE), "count": len(entries)}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def open_cooksafe_pdf(self) -> dict[str, Any]:
        if not COOKSAFE_PDF.exists():
            return {"ok": False, "error": f"File not found: {COOKSAFE_PDF.name}"}
        try:
            os.startfile(str(COOKSAFE_PDF))
            return {"ok": True, "path": str(COOKSAFE_PDF)}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def export_manual_html(self, filename: str, html_content: str, open_after: bool = True) -> dict[str, Any]:
        try:
            safe_name = _safe_filename(filename)
            out_path = HS_EXPORTS_DIR / safe_name
            _atomic_write_text(out_path, html_content)
            if open_after:
                try:
                    os.startfile(str(out_path))
                except Exception:
                    pass
            return {"ok": True, "path": str(out_path), "filename": safe_name}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def open_exports_folder(self) -> dict[str, Any]:
        try:
            HS_EXPORTS_DIR.mkdir(parents=True, exist_ok=True)
            os.startfile(str(HS_EXPORTS_DIR))
            return {"ok": True, "path": str(HS_EXPORTS_DIR)}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def issue_handbook_pdf(
        self,
        staff_name: str = "",
        issue_date: str = "",
        quick_ref: dict[str, str] | None = None,
        open_after: bool = True,
        mobile: bool = False,
    ) -> dict[str, Any]:
        try:
            mod = _load_handbook_module()
            if mod is None:
                return {"ok": False, "error": "Handbook generator not found."}
            res = mod.generate_handbook(
                staff_name=staff_name or "",
                issue_date=issue_date or "",
                quick_ref=quick_ref,
                generate_pdf=True,
                mobile=bool(mobile),
            )
            if open_after:
                target = res.get("pdf_path") if res.get("pdf_ok") else res.get("html_path")
                if target:
                    try:
                        os.startfile(str(target))
                    except Exception:
                        pass
            return res
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def open_handbook_html(
        self,
        staff_name: str = "",
        issue_date: str = "",
        quick_ref: dict[str, str] | None = None,
        mobile: bool = False,
    ) -> dict[str, Any]:
        try:
            mod = _load_handbook_module()
            if mod is None:
                return {"ok": False, "error": "Handbook generator not found."}
            res = mod.generate_handbook(
                staff_name=staff_name or "",
                issue_date=issue_date or "",
                quick_ref=quick_ref,
                generate_pdf=False,
                mobile=bool(mobile),
            )
            if res.get("html_path"):
                try:
                    os.startfile(str(res["html_path"]))
                except Exception:
                    pass
            return res
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def get_google_wdb_config(self) -> dict[str, Any]:
        cfg = _load_google_wdb_config()
        cfg["script_path"] = str(GOOGLE_WDB_SCRIPT_FILE)
        cfg["guide_path"] = str(GOOGLE_WDB_GUIDE_FILE)
        cfg["sync_file_exists"] = GOOGLE_WDB_SYNC_FILE.exists()
        return cfg

    def save_google_wdb_config(self, payload: Any) -> dict[str, Any]:
        try:
            data = json.loads(payload) if isinstance(payload, str) else (payload or {})
            cfg = _load_google_wdb_config()
            if "feed_url" in data:
                cfg["feed_url"] = str(data.get("feed_url") or "").strip()
            if "api_key" in data:
                cfg["api_key"] = str(data.get("api_key") or "").strip()
            if "auto_sync_on_launch" in data:
                cfg["auto_sync_on_launch"] = bool(data.get("auto_sync_on_launch"))
            saved = _save_google_wdb_config(cfg)
            return {"ok": True, "config": saved}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def sync_google_wdb(
        self,
        rebuild: bool = True,
        feed_url: str | None = None,
        api_key: str | None = None,
    ) -> dict[str, Any]:
        try:
            if feed_url is not None or api_key is not None:
                cfg = _load_google_wdb_config()
                if feed_url is not None:
                    cfg["feed_url"] = str(feed_url).strip()
                if api_key is not None:
                    cfg["api_key"] = str(api_key).strip()
                _save_google_wdb_config(cfg)

            res = _fetch_and_save_google_wdb(feed_url or "", api_key)
            if not res.get("ok"):
                return res

            if rebuild:
                rebuilt, log_out = _run_rebuild_dashboard()
                res["rebuilt"] = rebuilt
                if not rebuilt:
                    res["ok"] = False
                    res["error"] = f"Synced {res.get('weeks_count', 0)} weeks, but dashboard rebuild failed: {log_out}"
                    return res
            else:
                res["rebuilt"] = False
            return res
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def get_google_wdb_script(self) -> dict[str, Any]:
        try:
            source = GOOGLE_WDB_SCRIPT_FILE.read_text(encoding="utf-8") if GOOGLE_WDB_SCRIPT_FILE.exists() else ""
            return {
                "ok": bool(source),
                "source": source,
                "script_path": str(GOOGLE_WDB_SCRIPT_FILE),
                "guide_path": str(GOOGLE_WDB_GUIDE_FILE),
            }
        except Exception as exc:
            return {"ok": False, "error": str(exc), "source": ""}

    def open_google_wdb_guide(self) -> dict[str, Any]:
        try:
            target = GOOGLE_WDB_GUIDE_FILE if GOOGLE_WDB_GUIDE_FILE.exists() else GOOGLE_WDB_SCRIPT_FILE
            if not target.exists():
                return {"ok": False, "error": "Sync guide not found."}
            os.startfile(str(target))
            return {"ok": True, "path": str(target)}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def open_external_url(self, url: str) -> dict[str, Any]:
        cleaned = str(url or "").strip()
        if not cleaned.startswith(("https://", "http://")):
            return {"ok": False, "error": "Only http/https URLs can be opened."}
        try:
            os.startfile(cleaned)
            return {"ok": True}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}


def needs_rebuild() -> bool:
    """Return True if the dashboard HTML is missing or older than any source or template file."""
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
    for extra in (TEMPLATE_HTML, REBUILD_SCRIPT, DOUBLE_ENTRY_ENGINE, GOOGLE_WDB_SYNC_FILE, BOOKKEEPING_ADJ_FILE):
        if extra.exists() and extra.stat().st_mtime > html_mtime:
            return True
    return False


def sync_google_wdb_on_launch() -> None:
    cfg = _load_google_wdb_config()
    if cfg.get("auto_sync_on_launch") and cfg.get("feed_url") and cfg.get("api_key"):
        try:
            _fetch_and_save_google_wdb(cfg["feed_url"], cfg["api_key"], timeout=12)
        except Exception:
            pass


def refresh_dashboard_if_needed() -> None:
    if REBUILD_SCRIPT.exists() and needs_rebuild():
        _run_rebuild_dashboard()


def _release_on_top(window: webview.Window) -> None:
    time.sleep(0.5)
    window.on_top = False


def main() -> None:
    sync_google_wdb_on_launch()
    refresh_dashboard_if_needed()
    api = AppAPI()
    window = webview.create_window(
        "Spill The Beans — Business & Staff Suite",
        str(DASHBOARD_HTML),
        width=1440,
        height=920,
        on_top=True,
        js_api=api,
    )
    webview.start(_release_on_top, window)


if __name__ == "__main__":
    main()
