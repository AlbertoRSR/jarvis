"""Herramienta rápida de Jarvis: el tiempo (ahora y próximos días) en cualquier sitio. Open-Meteo, gratis, sin clave, ~0,4 s.
Creada por mantenimiento el 19/12/2026 como primer ejemplo de herramienta propia (ver la skill crear-mis-herramientas)."""
import json, sys, urllib.parse, urllib.request

SCHEMA = {
    "name": "tiempo",
    "description": ("El tiempo AHORA y la previsión de hoy y los próximos días (hasta 7) en un lugar: temperatura, cielo, "
                    "lluvia, viento. Dato real al instante. Si Tony no dice dónde, es Madrid (donde vive)."),
    "parameters": {"type": "object", "properties": {
        "lugar": {"type": "string", "description": "Ciudad o pueblo (por defecto Madrid)."},
        "dias": {"type": "integer", "description": "Días de previsión, 1-7 (por defecto 3)."}}},
}
CIELO = {0: "despejado", 1: "casi despejado", 2: "intervalos nubosos", 3: "nublado", 45: "niebla", 48: "niebla con escarcha",
         51: "llovizna débil", 53: "llovizna", 55: "llovizna fuerte", 56: "llovizna helada", 57: "llovizna helada",
         61: "lluvia débil", 63: "lluvia", 65: "lluvia fuerte", 66: "lluvia helada", 67: "lluvia helada",
         71: "nevada débil", 73: "nevada", 75: "nevada fuerte", 77: "granizo fino", 80: "chubascos débiles", 81: "chubascos",
         82: "chubascos fuertes", 85: "chubascos de nieve", 86: "chubascos de nieve fuertes", 95: "tormenta",
         96: "tormenta con granizo", 99: "tormenta con granizo fuerte"}


def _json(url):
    with urllib.request.urlopen(url, timeout=6) as r:
        return json.load(r)


def handle(args, **_kw):
    lugar = str((args or {}).get("lugar") or "Madrid").strip()
    dias = max(1, min(7, int((args or {}).get("dias") or 3)))
    try:
        g = _json("https://geocoding-api.open-meteo.com/v1/search?count=5&language=es&name=" + urllib.parse.quote(lugar)).get("results") or []
        if not g:
            return f"ERROR: no encuentro el lugar «{lugar}»"
        g = next((x for x in g if x.get("country_code") == "ES"), g[0])  # a igualdad de nombre, España
        w = _json(f"https://api.open-meteo.com/v1/forecast?latitude={g['latitude']}&longitude={g['longitude']}"
                  "&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m,precipitation"
                  "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max"
                  f"&timezone=Europe%2FMadrid&forecast_days={dias}")
    except Exception as e:  # noqa: BLE001
        return f"ERROR: el servicio del tiempo no contesta ({e})"
    c, d = w["current"], w["daily"]
    return json.dumps({
        "lugar": f"{g['name']} ({g.get('admin1', '')}, {g.get('country', '')})",
        "ahora": {"hora": c["time"][11:], "grados": c["temperature_2m"], "sensacion": c["apparent_temperature"],
                  "cielo": CIELO.get(c["weather_code"], "?"), "viento_kmh": c["wind_speed_10m"], "lluvia_mm": c["precipitation"]},
        "dias": [{"fecha": d["time"][i], "cielo": CIELO.get(d["weather_code"][i], "?"), "max": d["temperature_2m_max"][i],
                  "min": d["temperature_2m_min"][i], "prob_lluvia_pct": d["precipitation_probability_max"][i],
                  "viento_max_kmh": d["wind_speed_10m_max"][i]} for i in range(len(d["time"]))],
        "fuente": "Open-Meteo"}, ensure_ascii=False)


if __name__ == "__main__":  # prueba: python3 tiempo.py '{"lugar": "Madrid"}'
    print(handle(json.loads(sys.argv[1]) if len(sys.argv) > 1 else {}))
