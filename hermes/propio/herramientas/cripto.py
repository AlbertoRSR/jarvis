"""Herramienta rápida de Jarvis: precio de cualquier criptomoneda ahora mismo. CoinGecko, gratis, sin clave.
Creada el 19/12/2026 a petición de Tony."""
import json, sys, urllib.parse, urllib.request

SCHEMA = {
    "name": "cripto",
    "description": ("Precio AHORA de una o varias criptomonedas (bitcoin, ethereum, solana, la que sea) en euros y dólares, "
                    "con el cambio de las últimas 24 h. Dato real al instante. Úsala siempre que Tony pregunte cuánto vale una cripto."),
    "parameters": {"type": "object", "properties": {
        "monedas": {"type": "array", "items": {"type": "string"},
                    "description": "Nombres o símbolos: «bitcoin», «btc», «ethereum», «sol»… (por defecto bitcoin)."}}},
}
ALIAS = {"btc": "bitcoin", "eth": "ethereum", "sol": "solana", "xrp": "ripple", "ada": "cardano", "doge": "dogecoin",
         "bnb": "binancecoin", "dot": "polkadot", "ltc": "litecoin", "link": "chainlink", "avax": "avalanche-2",
         "matic": "matic-network", "pol": "polygon-ecosystem-token", "trx": "tron", "ton": "the-open-network",
         "shib": "shiba-inu", "usdt": "tether", "usdc": "usd-coin", "xmr": "monero", "bch": "bitcoin-cash",
         "etereum": "ethereum", "ether": "ethereum"}


def _json(url):
    req = urllib.request.Request(url, headers={"User-Agent": "jarvis/1.0"})
    with urllib.request.urlopen(req, timeout=6) as r:
        return json.load(r)


def _id(nombre):
    n = nombre.strip().lower()
    if n in ALIAS:
        return ALIAS[n]
    try:
        coins = _json("https://api.coingecko.com/api/v3/search?query=" + urllib.parse.quote(n)).get("coins") or []
    except Exception:  # noqa: BLE001
        return n.replace(" ", "-")
    for c in coins:  # coincidencia exacta de id, nombre o símbolo; si no, la más grande
        if n in (c["id"], c["name"].lower(), c["symbol"].lower()):
            return c["id"]
    return coins[0]["id"] if coins else None


def handle(args, **_kw):
    ms = (args or {}).get("monedas") or ["bitcoin"]
    if isinstance(ms, str):
        ms = [ms]
    ids, fallos = {}, []
    for m in ms[:8]:
        i = _id(str(m))
        (ids.__setitem__(i, m) if i else fallos.append(m))
    if not ids:
        return f"ERROR: no encuentro ninguna cripto llamada {', '.join(fallos)}"
    try:
        d = _json("https://api.coingecko.com/api/v3/simple/price?vs_currencies=eur,usd&include_24hr_change=true&ids=" + ",".join(ids))
    except Exception as e:  # noqa: BLE001
        return f"ERROR: el servicio de precios no contesta ({e})"
    res = []
    for i, pedido in ids.items():
        p = d.get(i)
        if not p:
            fallos.append(pedido)
            continue
        res.append({"moneda": i, "eur": p.get("eur"), "usd": p.get("usd"),
                    "cambio_24h_pct": round(p.get("eur_24h_change") or 0, 2)})
    out = {"precios": res, "fuente": "CoinGecko"}
    if fallos:
        out["no_encontradas"] = fallos
    return json.dumps(out, ensure_ascii=False)


if __name__ == "__main__":  # prueba: python3 cripto.py '{"monedas": ["btc","ethereum"]}'
    print(handle(json.loads(sys.argv[1]) if len(sys.argv) > 1 else {}))
