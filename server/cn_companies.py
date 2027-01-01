"""Chinese A-share company and industry data, keyed by exact exchange code."""
from datetime import datetime, timezone
import re
from urllib.parse import urlsplit

import requests


def security(code):
    if not re.fullmatch(r"[034689]\d{5}", code):
        return None
    return code + (".SH" if code[0] == "6" else ".SZ" if code[0] in "03" else ".BJ")


def query(columns, condition, page=1, size=1000):
    response = requests.get(
        "https://datacenter-web.eastmoney.com/api/data/v1/get",
        params=dict(reportName="RPT_F10_BASIC_ORGINFO", columns=columns, filter=condition,
                    sortColumns="SECUCODE", sortTypes="1", pageNumber=page, pageSize=size),
        timeout=(3, 7),
    )
    response.raise_for_status()
    return response.json().get("result") or {}


def industry(row):
    text = row.get("EM2016") or row.get("INDUSTRYCSRC1") or ""
    return text.split("-")[-1].strip()[:64]


def sectors():
    result = {}
    for page in range(1, 16):
        batch = query("SECUCODE,STR_CODEA,EM2016,INDUSTRYCSRC1",
                      '(STR_CODEA>="000001")(STR_CODEA<="999999")', page)
        for row in batch["data"]:
            code = row.get("STR_CODEA") or ""
            name = industry(row)
            if name and security(code) == row["SECUCODE"] and security(code):
                result[code] = (name, 0)
        if page >= batch["pages"]:
            if len(result) < 4500:
                raise ValueError("Incomplete industry response")
            return result
    raise ValueError("Industry response exceeded page limit")


def profile(code):
    symbol = security(code)
    if not symbol:
        return None
    data = query("SECUCODE,ORG_NAME,MAIN_BUSINESS,PROVINCE,TRADE_MARKET,EM2016,INDUSTRYCSRC1,ORG_WEB",
                 f'(SECUCODE="{symbol}")', size=1)
    for row in data.get("data") or []:
        if row.get("SECUCODE") != symbol or not row.get("ORG_NAME"):
            continue
        website = (row.get("ORG_WEB") or "").split(";")[0].strip()
        if website.startswith("www."):
            website = "https://" + website
        url = urlsplit(website)
        if url.scheme not in ("https", "http") or not url.hostname or url.username:
            website = ""
        return {
            "name": row["ORG_NAME"][:180],
            "location": row.get("PROVINCE") or "",
            "industry": industry(row),
            "exchange": row.get("TRADE_MARKET") or "",
            "summary": (row.get("MAIN_BUSINESS") or "")[:1200],
            "website": website,
            "source": "东方财富",
            "url": f"https://data.eastmoney.com/stockdata/{code}.html",
            "updated": datetime.now(timezone.utc).isoformat(),
        }
    return None
