#!/usr/bin/env python3
"""
Сборщик данных Ozon Seller API -> Supabase (для запуска по расписанию на сервере Contabo).
Читает ключи из ~/.ostatki-tovara/.env (или переменных окружения).
Никаких секретов в коде нет.
"""

from __future__ import annotations

import json
import os
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path


def load_env(path: Path) -> dict[str, str]:
    env = dict(os.environ)
    if path.exists():
        for line in path.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            env[k.strip()] = v.strip().strip('"').strip("'")
    return env


def http_json(url: str, method: str, headers: dict[str, str], payload: object | None = None, retries: int = 3) -> object:
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8") if payload is not None else None
    last_err: Exception | None = None
    for attempt in range(retries):
        req = urllib.request.Request(url, data=data, method=method, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                body = resp.read().decode("utf-8")
                return json.loads(body) if body.strip() else {}
        except urllib.error.HTTPError as e:
            err_body = e.read().decode("utf-8", errors="replace")
            last_err = RuntimeError(f"HTTP {e.code} on {url}: {err_body[:300]}")
            if e.code == 429:
                time.sleep(4.0 * (attempt + 1))
                continue
            if e.code in (500, 502, 503, 504):
                time.sleep(2.0 * (attempt + 1))
                continue
            raise last_err
        except Exception as e:
            last_err = e
            time.sleep(1.5 * (attempt + 1))
    raise last_err or RuntimeError(f"Request failed: {url}")


def ozon_post(endpoint: str, payload: dict, cid: str, key: str) -> dict:
    time.sleep(1.2)
    return http_json(
        f"https://api-seller.ozon.ru{endpoint}",
        "POST",
        {"Client-Id": cid, "Api-Key": key, "Content-Type": "application/json"},
        payload,
        retries=5,
    )


def fetch_bundle_items(bundle_ids: list[str], cid: str, key: str) -> list[dict]:
    if not bundle_ids:
        return []
    items: list[dict] = []
    for i in range(0, len(bundle_ids), 50):
        chunk = bundle_ids[i : i + 50]
        last_id = ""
        while True:
            payload: dict[str, object] = {"bundle_ids": chunk, "limit": 100}
            if last_id:
                payload["last_id"] = last_id
            res = ozon_post("/v1/supply-order/bundle", payload, cid, key)
            items.extend(res.get("items", []))
            if not res.get("has_next") or not res.get("last_id"):
                break
            last_id = str(res["last_id"])
            time.sleep(0.45)
        time.sleep(0.45)
    return items


def fetch_returns(cid: str, key: str, days_back: int = 90) -> list[dict]:
    now = datetime.now(timezone.utc)
    seen_ids: set[int] = set()
    all_rets: list[dict] = []
    step = 60
    for offset in range(0, days_back, step):
        t_to = now - timedelta(days=offset)
        t_from = now - timedelta(days=min(days_back, offset + step))
        last_id = 0
        for _ in range(20):
            res = ozon_post(
                "/v1/returns/list",
                {
                    "filter": {
                        "logistic_return_date": {
                            "time_from": t_from.strftime("%Y-%m-%dT%H:%M:%SZ"),
                            "time_to": t_to.strftime("%Y-%m-%dT%H:%M:%SZ"),
                        }
                    },
                    "limit": 500,
                    "last_id": last_id,
                },
                cid,
                key,
            )
            batch = res.get("returns", [])
            for r in batch:
                rid = r.get("id")
                if rid not in seen_ids:
                    seen_ids.add(rid)
                    all_rets.append(r)
            if not res.get("has_next") or not batch:
                break
            last_id = batch[-1]["id"]
            time.sleep(0.2)
    return all_rets


def supabase_upsert(sb_url: str, svc_key: str, table: str, rows: list[dict], on_conflict: str) -> None:
    if not rows:
        return
    headers = {
        "apikey": svc_key,
        "Authorization": f"Bearer {svc_key}",
        "Content-Type": "application/json",
        "Prefer": "resolution=merge-duplicates,return=minimal",
    }
    for i in range(0, len(rows), 200):
        http_json(
            f"{sb_url}/rest/v1/{table}?on_conflict={on_conflict}",
            "POST",
            headers,
            rows[i : i + 200],
        )


def wb_req(url: str, token: str, method: str = "GET", payload: object | None = None) -> object:
    headers = {"Authorization": token}
    if payload is not None:
        headers["Content-Type"] = "application/json"
    return http_json(url, method, headers, payload, retries=4)


def sync_wb(env: dict[str, str], sb_url: str, svc_key: str) -> str:
    token = env.get("WB_API_TOKEN", "")
    if not token:
        return "WB пропущен (нет WB_API_TOKEN)"

    # 1. Content API: photos, titles, and barcode -> nmID map
    nm_meta: dict[str, dict] = {}
    barcode_to_nm: dict[str, str] = {}
    all_barcodes: set[str] = set()
    try:
        cursor: dict[str, object] = {"limit": 100}
        for _ in range(10):
            res = wb_req(
                "https://content-api.wildberries.ru/content/v2/get/cards/list",
                token,
                method="POST",
                payload={"settings": {"cursor": cursor, "filter": {"withPhoto": -1}}},
            )
            cards = res.get("cards", []) if isinstance(res, dict) else []
            for c in cards:
                nm = str(c.get("nmID") or "")
                if not nm:
                    continue
                photos = c.get("photos") or []
                img = ""
                if photos and isinstance(photos[0], dict):
                    img = photos[0].get("tm") or photos[0].get("c246x328") or photos[0].get("big") or ""
                first_bc = ""
                for sz in c.get("sizes") or []:
                    for bc in sz.get("skus") or []:
                        if bc:
                            bcs = str(bc)
                            barcode_to_nm[bcs] = nm
                            all_barcodes.add(bcs)
                            if not first_bc:
                                first_bc = bcs
                nm_meta[nm] = {
                    "title": c.get("title") or c.get("vendorCode") or f"WB {nm}",
                    "vendorCode": c.get("vendorCode") or nm,
                    "barcode": first_bc or nm,
                    "image": img,
                }
            cur_out = (res.get("cursor") or {}) if isinstance(res, dict) else {}
            if len(cards) < 100 or not cur_out.get("nmID"):
                break
            cursor = {"limit": 100, "updatedAt": cur_out.get("updatedAt"), "nmID": cur_out.get("nmID")}
            time.sleep(0.3)
    except Exception as exc:
        print(f"Предупреждение WB Content API: {exc}", file=sys.stderr)

    # 1b. FBS warehouses & current listed FBS stocks
    fbs_by_nm: dict[str, int] = {}
    fbs_wh_by_nm: dict[str, list[dict]] = {}
    fbs_active_wh_names: list[str] = []
    try:
        wh_list = wb_req("https://marketplace-api.wildberries.ru/api/v3/warehouses", token, method="GET")
        bc_list = sorted(all_barcodes)
        if isinstance(wh_list, list) and bc_list:
            for wh in wh_list:
                wid = wh.get("id")
                wname = str(wh.get("name") or f"ФБС {wid}")
                if not wid:
                    continue
                wh_total = 0
                for i in range(0, len(bc_list), 1000):
                    st_res = wb_req(
                        f"https://marketplace-api.wildberries.ru/api/v3/stocks/{wid}",
                        token,
                        method="POST",
                        payload={"skus": bc_list[i : i + 1000]},
                    )
                    stocks = (st_res.get("stocks") or []) if isinstance(st_res, dict) else []
                    for s in stocks:
                        amt = int(s.get("amount") or 0)
                        if amt <= 0:
                            continue
                        nm = barcode_to_nm.get(str(s.get("sku") or ""))
                        if not nm:
                            continue
                        wh_total += amt
                        fbs_by_nm[nm] = fbs_by_nm.get(nm, 0) + amt
                        fbs_wh_by_nm.setdefault(nm, []).append({"name": wname, "amount": amt})
                if wh_total > 0:
                    fbs_active_wh_names.append(wname)
    except Exception as exc:
        print(f"Предупреждение WB FBS API: {exc}", file=sys.stderr)

    # 2. Warehouse remains (async report task)
    base = "https://seller-analytics-api.wildberries.ru/api/v1/warehouse_remains"
    task_res = wb_req(f"{base}?groupBySa=true&groupByNm=true&groupByBarcode=true", token, method="GET")
    task_id = (task_res.get("data") or {}).get("taskId") if isinstance(task_res, dict) else None
    if not task_id:
        raise RuntimeError(f"WB warehouse_remains не вернул taskId: {task_res}")

    for _ in range(20):
        time.sleep(2.0)
        st_res = wb_req(f"{base}/tasks/{task_id}/status", token, method="GET")
        status = (st_res.get("data") or {}).get("status") if isinstance(st_res, dict) else None
        if status == "done":
            break
        if status in ("purged", "canceled", "error"):
            raise RuntimeError(f"WB task {task_id} failed: {status}")

    remains = wb_req(f"{base}/tasks/{task_id}/download", token, method="GET")
    if not isinstance(remains, list):
        raise RuntimeError("WB warehouse_remains download returned non-list")

    # 3. Orders over last 7 days (non-cancelled), strictly split by warehouseType (FBS vs FBO)
    days_window = 7
    since = (datetime.now(timezone.utc) - timedelta(days=days_window)).strftime("%Y-%m-%d")
    fbo_orders_by_nm_wh: dict[tuple[str, str], int] = {}
    fbs_orders_by_nm: dict[str, int] = {}
    orders_by_nm_total: dict[str, int] = {}

    def normalize_wb_fbo_wh(wname: str) -> str:
        low = wname.lower()
        if "рф" in low or "пфц" in low or "сфо" in low:
            return "Склад WB РФ (FBO)"
        return wname

    try:
        orders = wb_req(
            f"https://statistics-api.wildberries.ru/api/v1/supplier/orders?dateFrom={since}",
            token,
            method="GET",
        )
        if isinstance(orders, list):
            for o in orders:
                if o.get("isCancel"):
                    continue
                nm = str(o.get("nmId") or "")
                if not nm:
                    continue
                wtype = str(o.get("warehouseType") or "").strip().lower()
                wh = str(o.get("warehouseName") or "Склад WB")
                orders_by_nm_total[nm] = orders_by_nm_total.get(nm, 0) + 1
                if "продавц" in wtype:
                    fbs_orders_by_nm[nm] = fbs_orders_by_nm.get(nm, 0) + 1
                else:
                    norm_wh = normalize_wb_fbo_wh(wh)
                    fbo_orders_by_nm_wh[(nm, norm_wh)] = fbo_orders_by_nm_wh.get((nm, norm_wh), 0) + 1
    except Exception as exc:
        print(f"Предупреждение WB Orders API: {exc}", file=sys.stderr)

    # Group remains by nmId (normalizing RF FBO warehouses to match WB orders reporting)
    by_nm: dict[str, dict] = {}
    for item in remains:
        nm = str(item.get("nmId") or "")
        if not nm:
            continue
        meta = nm_meta.get(nm, {})
        rec = by_nm.setdefault(
            nm,
            {
                "nmId": nm,
                "vendorCode": item.get("vendorCode") or meta.get("vendorCode") or nm,
                "name": meta.get("title") or item.get("vendorCode") or f"WB {nm}",
                "barcode": str(item.get("barcode") or nm),
                "image": meta.get("image", ""),
                "toClient": 0,
                "fromClient": 0,
                "whStock": {},
            },
        )
        for w in item.get("warehouses") or []:
            wname = str(w.get("warehouseName") or "")
            qty = int(w.get("quantity") or 0)
            if wname == "В пути до получателей":
                rec["toClient"] += qty
            elif wname == "В пути возвраты на склад WB":
                rec["fromClient"] += qty
            elif wname == "Всего находится на складах":
                continue
            elif wname:
                norm_wh = normalize_wb_fbo_wh(wname)
                rec["whStock"][norm_wh] = rec["whStock"].get(norm_wh, 0) + qty

    # Build normalized product list matching frontend schema
    products = []
    wh_idx = 1
    all_nms = set(by_nm.keys()) | set(orders_by_nm_total.keys()) | set(fbs_by_nm.keys())
    for nm in all_nms:
        rec = by_nm.get(nm)
        if not rec:
            meta = nm_meta.get(nm, {})
            rec = {
                "nmId": nm,
                "vendorCode": meta.get("vendorCode") or nm,
                "name": meta.get("title") or f"WB {nm}",
                "barcode": meta.get("barcode") or nm,
                "image": meta.get("image", ""),
                "toClient": 0,
                "fromClient": 0,
                "whStock": {},
            }

        wh_names = set(rec["whStock"].keys()) | {
            wh for (n, wh) in fbo_orders_by_nm_wh.keys() if n == nm
        }
        warehouses = []
        total_sale = 0
        for wname in sorted(wh_names):
            in_sale = rec["whStock"].get(wname, 0)
            ads = round(fbo_orders_by_nm_wh.get((nm, wname), 0) / days_window, 2)
            if in_sale == 0 and ads == 0:
                continue
            total_sale += in_sale
            warehouses.append(
                {
                    "id": f"wb-wh-{wh_idx}",
                    "platform": "wb",
                    "name": wname,
                    "inSale": in_sale,
                    "inTransit": 0,
                    "inAcceptance": 0,
                    "toClient": 0,
                    "fromClient": 0,
                    "dailySales": ads,
                }
            )
            wh_idx += 1

        # Attach toClient / fromClient on first warehouse (or dedicated row if no active warehouses)
        if rec["toClient"] > 0 or rec["fromClient"] > 0:
            if warehouses:
                warehouses[0]["toClient"] = rec["toClient"]
                warehouses[0]["fromClient"] = rec["fromClient"]
            else:
                warehouses.append(
                    {
                        "id": f"wb-transit-{wh_idx}",
                        "platform": "wb",
                        "name": "В пути (клиенты WB)",
                        "inSale": 0,
                        "inTransit": 0,
                        "inAcceptance": 0,
                        "toClient": rec["toClient"],
                        "fromClient": rec["fromClient"],
                        "dailySales": 0,
                    }
                )
                wh_idx += 1

        fbs_qty = fbs_by_nm.get(nm, 0)
        fbs_ads = round(fbs_orders_by_nm.get(nm, 0) / days_window, 2)
        fbs_whs = [dict(x, dailySales=fbs_ads) for x in fbs_wh_by_nm.get(nm, [])]
        if not fbs_whs and fbs_ads > 0:
            fbs_whs = [{"name": "Склад продавца (ФБС)", "amount": 0, "dailySales": fbs_ads}]
        if not warehouses and fbs_qty == 0 and fbs_ads == 0:
            continue

        total_orders_day = orders_by_nm_total.get(nm, 0) / days_window
        warehouses.sort(key=lambda w: -(w["dailySales"] * 100 + w["inSale"]))
        products.append(
            {
                "id": f"wb-{nm}",
                "name": rec["name"],
                "barcode": rec["barcode"],
                "image": rec["image"],
                "ozonSku": rec["vendorCode"],
                "wbSku": nm,
                "ffStock": 0,
                "plannedQty": fbs_qty,
                "fbsStock": fbs_qty,
                "fbsDailySales": fbs_ads,
                "fbsWarehouses": fbs_whs,
                "warehouses": warehouses,
                "_sort": total_sale + rec["toClient"] + rec["fromClient"] + fbs_qty + total_orders_day * 15,
            }
        )

    products.sort(key=lambda p: -p["_sort"])
    for p in products:
        p.pop("_sort", None)

    now_iso = datetime.now(timezone.utc).isoformat(timespec="seconds")
    total_fbs = sum(fbs_by_nm.values())
    payload = {
        "version": 2,
        "updatedAt": now_iso,
        "source": "WB Seller API (КГ · автообновление)",
        "ordersWindowDays": days_window,
        "fbsSummary": {
            "totalQty": total_fbs,
            "warehouses": fbs_active_wh_names,
        },
        "productsCount": len(products),
        "products": products,
    }
    supabase_upsert(
        sb_url,
        svc_key,
        "app_snapshots",
        [
            {
                "id": "wb_main",
                "updated_at": now_iso,
                "source": "WB Seller API (КГ)",
                "payload": payload,
            }
        ],
        on_conflict="id",
    )

    # 4. WB PVZ returns / defects (/api/analytics/v1/item-returns: active + archive over 365 days)
    wb_defects_count = 0
    try:
        d_to = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        d_from = (datetime.now(timezone.utc) - timedelta(days=365)).strftime("%Y-%m-%d")
        all_ret_rows: list[dict] = []
        seen_shk: set[str] = set()

        for st_mode in ("active", "archive"):
            offset = 0
            for _ in range(10):
                r_url = (
                    f"https://seller-analytics-api.wildberries.ru/api/analytics/v1/item-returns"
                    f"?dateFrom={d_from}&dateTo={d_to}&status={st_mode}&limit=1000&offset={offset}"
                )
                r_res = wb_req(r_url, token, method="GET")
                batch = (r_res.get("report") or []) if isinstance(r_res, dict) else []
                for row in batch:
                    row["_mode"] = st_mode
                    uniq = str(row.get("srid") or row.get("shkId") or row.get("orderId") or len(all_ret_rows))
                    key_u = f"{st_mode}:{uniq}"
                    if key_u not in seen_shk:
                        seen_shk.add(key_u)
                        all_ret_rows.append(row)
                if len(batch) < 1000:
                    break
                offset += 1000
                time.sleep(0.5)

        by_nm_def: dict[str, dict] = {}
        def_totals = {"movingToPvz": 0, "readyAtPvz": 0, "pickedUp": 0, "expired": 0}
        earliest_dt = ""
        for r in all_ret_rows:
            nm = str(r.get("nmId") or "")
            meta = nm_meta.get(nm, {})
            offer = meta.get("vendorCode") or nm or "Без артикула"
            name = meta.get("title") or r.get("subjectName") or offer
            pvz = str(r.get("dstOfficeAddress") or "")
            dt = str(r.get("orderDt") or r.get("completedDt") or "")[:10]
            if dt and (not earliest_dt or dt < earliest_dt):
                earliest_dt = dt
            rs = str(r.get("returnStatus") or "").strip()
            rs_low = rs.lower()
            mode = r.get("_mode")

            rec_d = by_nm_def.setdefault(
                offer,
                {
                    "offerId": offer,
                    "sku": nm,
                    "name": name,
                    "pvz": pvz,
                    "movingToPvz": 0,
                    "readyAtPvz": 0,
                    "pickedUp": 0,
                    "expired": 0,
                },
            )
            if pvz and not rec_d["pvz"]:
                rec_d["pvz"] = pvz

            if mode == "active":
                if "готов к выдач" in rs_low or rs_low == "в пвз" or "ожидает выдач" in rs_low:
                    rec_d["readyAtPvz"] += 1
                    def_totals["readyAtPvz"] += 1
                else:
                    rec_d["movingToPvz"] += 1
                    def_totals["movingToPvz"] += 1
            else:
                if "выдано" in rs_low or "получен" in rs_low:
                    rec_d["pickedUp"] += 1
                    def_totals["pickedUp"] += 1
                else:
                    rec_d["expired"] += 1
                    def_totals["expired"] += 1

        wb_def_list = sorted(
            by_nm_def.values(),
            key=lambda d: -(d["readyAtPvz"] * 1000 + d["movingToPvz"] * 100 + d["pickedUp"] + d["expired"]),
        )
        wb_defects_count = sum(def_totals.values())
        supabase_upsert(
            sb_url,
            svc_key,
            "app_snapshots",
            [
                {
                    "id": "wb_defects",
                    "updated_at": now_iso,
                    "source": "WB Item Returns API (КГ · 365 дн.)",
                    "payload": {
                        "summary": {**def_totals, "totalAll": wb_defects_count, "sinceDate": earliest_dt},
                        "defects": wb_def_list,
                    },
                }
            ],
            on_conflict="id",
        )
    except Exception as exc:
        print(f"Предупреждение WB Item Returns API: {exc}", file=sys.stderr)

    sum_sale = sum(sum(w["inSale"] for w in p["warehouses"]) for p in products)
    sum_tc = sum(sum(w["toClient"] for w in p["warehouses"]) for p in products)
    sum_fc = sum(sum(w["fromClient"] for w in p["warehouses"]) for p in products)
    return f"app_snapshots(wb_main)={len(products)} арт. (FBO={sum_sale}, FBS={total_fbs}, к клиенту={sum_tc}, от клиента={sum_fc}), wb_defects={wb_defects_count}"


def main() -> int:
    env = load_env(Path.home() / ".ostatki-tovara" / ".env")
    cid = env.get("OZON_CLIENT_ID", "")
    key = env.get("OZON_API_KEY", "")
    sb_url = env.get("SUPABASE_URL", "").rstrip("/")
    svc_key = env.get("SUPABASE_SERVICE_ROLE_KEY", "")

    if not all((cid, key, sb_url, svc_key)):
        print("ОШИБКА: в ~/.ostatki-tovara/.env не хватает OZON_* или SUPABASE_* ключей.", file=sys.stderr)
        return 1

    # 1. Supply orders (Transit, Acceptance, Planned)
    sup_list = ozon_post(
        "/v3/supply-order/list",
        {
            "filter": {
                "states": [
                    "DATA_FILLING",
                    "READY_TO_SUPPLY",
                    "ACCEPTED_AT_SUPPLY_WAREHOUSE",
                    "IN_TRANSIT",
                    "ACCEPTANCE_AT_STORAGE_WAREHOUSE",
                    "REPORTS_CONFIRMATION_AWAITING",
                    "REPORT_REJECTED",
                ]
            },
            "limit": 100,
            "sort_by": "ORDER_CREATION",
            "sort_dir": "DESC",
        },
        cid,
        key,
    )
    order_ids = sup_list.get("order_ids", [])
    sup_details = ozon_post("/v3/supply-order/get", {"order_ids": order_ids}, cid, key) if order_ids else {"orders": []}

    transit_bundles: list[str] = []
    accept_bundles: list[str] = []
    planned_bundles: list[str] = []
    planned_orders_count = 0
    planned_clusters_count = 0

    for o in sup_details.get("orders", []):
        ostate = o.get("state")
        has_planned = False
        for s in o.get("supplies", []):
            st = s.get("state") or ostate
            bid = s.get("bundle_id")
            if not bid:
                continue
            if st in ("IN_TRANSIT", "ACCEPTED_AT_SUPPLY_WAREHOUSE"):
                transit_bundles.append(bid)
            elif st == "ACCEPTANCE_AT_STORAGE_WAREHOUSE":
                accept_bundles.append(bid)
            elif st in ("DATA_FILLING", "READY_TO_SUPPLY"):
                planned_bundles.append(bid)
                planned_clusters_count += 1
                has_planned = True
        if has_planned:
            planned_orders_count += 1

    transit_by_sku: dict[str, int] = {}
    accept_by_sku: dict[str, int] = {}
    planned_by_sku: dict[str, int] = {}
    for it in fetch_bundle_items(transit_bundles, cid, key):
        s = str(it.get("sku"))
        transit_by_sku[s] = transit_by_sku.get(s, 0) + int(it.get("quantity") or 0)
    for it in fetch_bundle_items(accept_bundles, cid, key):
        s = str(it.get("sku"))
        accept_by_sku[s] = accept_by_sku.get(s, 0) + int(it.get("quantity") or 0)
    for it in fetch_bundle_items(planned_bundles, cid, key):
        s = str(it.get("sku"))
        planned_by_sku[s] = planned_by_sku.get(s, 0) + int(it.get("quantity") or 0)

    # 2. Product catalog
    plist = ozon_post("/v3/product/list", {"filter": {"visibility": "ALL"}, "limit": 1000}, cid, key)
    pids = [i["product_id"] for i in plist["result"]["items"]]
    sku_meta: dict[str, dict] = {}
    for i in range(0, len(pids), 100):
        info = ozon_post("/v3/product/info/list", {"product_id": pids[i : i + 100]}, cid, key)
        for it in info.get("items", []):
            sources = it.get("sources", [])
            sku = next((s.get("sku") for s in sources if s.get("source") == "fbo"), None) or it.get("sku")
            if not sku:
                continue
            barcodes = it.get("barcodes") or []
            pimg = it.get("primary_image")
            if isinstance(pimg, list):
                img_url = pimg[0] if pimg else ""
            else:
                img_url = str(pimg or "")
            if not img_url:
                imgs = it.get("images") or []
                img_url = imgs[0] if imgs else ""
            sku_meta[str(sku)] = {
                "name": it.get("name") or it.get("offer_id") or f"SKU {sku}",
                "offer_id": it.get("offer_id") or str(sku),
                "barcode": barcodes[0] if barcodes else str(sku),
                "image": img_url,
                "sku": str(sku),
            }

    # 3. Stocks grouped by cluster
    skus = sorted(set(sku_meta.keys()) | set(transit_by_sku.keys()) | set(accept_by_sku.keys()) | set(planned_by_sku.keys()))
    all_rows = []
    for i in range(0, len(skus), 100):
        st = ozon_post("/v1/analytics/stocks", {"skus": skus[i : i + 100]}, cid, key)
        all_rows.extend(st.get("items", []))

    by_sku: dict[str, list[dict]] = {}
    for r in all_rows:
        by_sku.setdefault(str(r.get("sku")), []).append(r)

    products = []
    wh_idx = 1
    for sku in skus:
        rows = by_sku.get(sku, [])
        meta = sku_meta.get(
            sku,
            {
                "name": (rows[0].get("name") if rows else sku),
                "offer_id": (rows[0].get("offer_id") if rows else sku),
                "barcode": sku,
            },
        )
        clusters: dict[str, dict] = {}
        for r in rows:
            cname = r.get("cluster_name") or r.get("warehouse_name") or "Прочие склады"
            c = clusters.setdefault(cname, {"inSale": 0, "toClient": 0, "fromClient": 0, "ads": 0.0})
            c["inSale"] += int(r.get("available_stock_count") or 0)
            c["toClient"] += int(r.get("outbound_pending_delivery") or 0)
            c["fromClient"] += int(r.get("return_from_customer_stock_count") or 0)
            c["ads"] = max(c["ads"], round(float(r.get("ads_cluster") or 0), 2))

        warehouses = []
        prod_activity = 0.0
        for cname, c in clusters.items():
            if (c["inSale"] + c["toClient"] + c["fromClient"]) == 0 and c["ads"] == 0:
                continue
            prod_activity += c["inSale"] + c["toClient"] + c["fromClient"] + c["ads"] * 10
            warehouses.append({
                "id": f"cl-{wh_idx}",
                "platform": "ozon",
                "name": cname,
                "inSale": c["inSale"],
                "inTransit": 0,
                "inAcceptance": 0,
                "toClient": c["toClient"],
                "fromClient": c["fromClient"],
                "dailySales": c["ads"],
            })
            wh_idx += 1

        t_qty = transit_by_sku.get(sku, 0)
        a_qty = accept_by_sku.get(sku, 0)
        pl_qty = planned_by_sku.get(sku, 0)
        if t_qty > 0 or a_qty > 0:
            prod_activity += t_qty + a_qty
            warehouses.append({
                "id": f"sup-{wh_idx}",
                "platform": "ozon",
                "name": "Поставки Ozon (в пути / приёмка)",
                "inSale": 0,
                "inTransit": t_qty,
                "inAcceptance": a_qty,
                "toClient": 0,
                "fromClient": 0,
                "dailySales": 0,
            })
            wh_idx += 1

        if not warehouses and pl_qty == 0:
            continue
        warehouses.sort(key=lambda w: -(w["dailySales"] * 100 + w["inSale"] + w["inTransit"] + w["inAcceptance"]))
        products.append({
            "id": f"ozon-{sku}",
            "name": meta["name"],
            "barcode": meta["barcode"],
            "image": meta.get("image", ""),
            "ozonSku": meta["offer_id"],
            "wbSku": "",
            "ffStock": 0,
            "plannedQty": pl_qty,
            "warehouses": warehouses,
            "_sort": prod_activity + pl_qty,
        })

    products.sort(key=lambda p: -p["_sort"])
    for p in products:
        p.pop("_sort", None)

    now_iso = datetime.now(timezone.utc).isoformat(timespec="seconds")

    # Upsert main snapshot into app_snapshots
    snapshot_payload = {
        "version": 2,
        "updatedAt": now_iso,
        "source": "Ozon Seller API (автообновление)",
        "plannedSummary": {
            "totalQty": sum(planned_by_sku.values()),
            "ordersCount": planned_orders_count,
            "clustersCount": planned_clusters_count,
        },
        "productsCount": len(products),
        "products": products,
    }
    supabase_upsert(
        sb_url,
        svc_key,
        "app_snapshots",
        [
            {
                "id": "ozon_main",
                "updated_at": now_iso,
                "source": "Ozon Seller API",
                "payload": snapshot_payload,
            }
        ],
        on_conflict="id",
    )

    # 4. Cumulative defects / PVZ returns -> upsert by return_id into ozon_defects
    days_back = int(env.get("OZON_RETURNS_DAYS", "365"))
    all_rets = fetch_returns(cid, key, days_back=days_back)
    defect_rows = []
    for r in all_rets:
        vis = (r.get("visual") or {}).get("status") or {}
        sysn = vis.get("sys_name") or ""
        if sysn not in ("MovingToSeller", "WaitingShipment", "ArrivedAtReturnPlace", "ReceivedBySeller", "Utilized", "WriteOff"):
            continue
        prod = r.get("product") or {}
        sku = str(prod.get("sku") or "")
        offer = prod.get("offer_id") or sku_meta.get(sku, {}).get("offer_id") or sku or "Без артикула"
        name = prod.get("name") or sku_meta.get(sku, {}).get("name") or offer
        pvz = (r.get("target_place") or {}).get("name") or (r.get("place") or {}).get("name") or ""
        ret_date = (r.get("logistic") or {}).get("return_date") or None
        defect_rows.append(
            {
                "return_id": int(r["id"]),
                "offer_id": offer,
                "sku": sku,
                "name": name,
                "pvz": pvz,
                "status": sysn,
                "qty": int(prod.get("quantity") or 1),
                "return_date": ret_date,
                "updated_at": now_iso,
            }
        )

    supabase_upsert(sb_url, svc_key, "ozon_defects", defect_rows, on_conflict="return_id")

    wb_summary = ""
    try:
        wb_summary = sync_wb(env, sb_url, svc_key)
    except Exception as exc:
        wb_summary = f"WB ОШИБКА: {exc}"
        print(wb_summary, file=sys.stderr)

    print(f"OK [{now_iso}]: app_snapshots(ozon_main)={len(products)} артикулов, ozon_defects={len(defect_rows)} записей | {wb_summary}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
