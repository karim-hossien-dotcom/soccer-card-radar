#!/usr/bin/env python3
"""Stadium rows for the Scout map (R6): apps/dashboard/src/data/stadiums.json.

Run from the repo root:  python3 tools/scout/stadiums.py [--all]

For every club in apps/dashboard/src/data/scout.json that has no row yet (or every club with --all) this sends ONE
OpenStreetMap Nominatim search (at least 1.1 s apart, descriptive User-Agent) for the text in QUERIES and keeps the
first result that OSM itself tags as a stadium / sports ground. The stadium name, latitude, longitude and the source
link are what OSM returned, never typed in here. A club gets NO row, and is printed under MISSING, when it has no
QUERIES entry, nothing stadium-like comes back, or the result is more than MAX_KM from the club's city in scout.json.
A refused or throttled host stops the run; rows already read are still written, and a later run
without --all picks up where it stopped.

What this does NOT verify: that the club plays there. QUERIES (club -> search text) is the one hand-kept part; check
a new club's ground against a current source before adding its line.
No colours: the page has no club badge (Karim, Dec 23 2026); club and stadium are shown as text.
Casa Pia AC is left out of QUERIES on purpose: it plays home games at the Estádio Municipal de Rio Maior, more than
MAX_KM from Lisbon (its city in scout.json), so it flies to the city only.
"""
import json
import math
import sys
import time
import urllib.parse
import urllib.request

API = "https://nominatim.openstreetmap.org/search"
UA = "scout-stadium-lookup/1.0 (hobby soccer map; stadium coordinates build script)"
SCOUT = "apps/dashboard/src/data/scout.json"
OUT = "apps/dashboard/src/data/stadiums.json"
MAX_KM = 60
STADIUM_TYPES = {("leisure", "stadium"), ("leisure", "sports_centre"), ("leisure", "pitch"), ("building", "stadium"), ("building", "grandstand")}

# Club exactly as scout.json spells it -> Nominatim search text.
QUERIES = {
    "Anderlecht": "Lotto Park, Anderlecht", "Club Brugge": "Jan Breydelstadion, Brugge", "Genk": "Cegeka Arena, Genk",
    "Lommel": "Soevereinstadion, Lommel", "OH Leuven": "Den Dreef, Leuven",
    "1. FC Köln": "RheinEnergieStadion, Köln", "1. FC Union Berlin": "Stadion An der Alten Försterei, Berlin",
    "Borussia Dortmund": "Signal Iduna Park, Dortmund", "Borussia Mönchengladbach": "Borussia-Park, Mönchengladbach",
    "Eintracht Frankfurt": "Deutsche Bank Park, Frankfurt", "FC Augsburg": "WWK Arena, Augsburg",
    "FC Bayern München": "Allianz Arena, München", "FC Schalke 04": "Veltins-Arena, Gelsenkirchen",
    "RB Leipzig": "Red Bull Arena, Leipzig", "SC Paderborn 07": "Home Deluxe Arena, Paderborn",
    "SV Elversberg": "Ursapharm-Arena, Elversberg",
    "Middlesbrough": "Riverside Stadium, Middlesbrough", "Swansea City": "Swansea.com Stadium, Swansea",
    "West Ham United": "London Stadium, London", "Wolverhampton Wanderers": "Molineux Stadium, Wolverhampton",
    "Ajax": "Johan Cruijff ArenA, Amsterdam", "FC Groningen": "Euroborg, Groningen", "Feyenoord": "De Kuip, Rotterdam",
    "NEC Nijmegen": "Goffertstadion, Nijmegen", "PSV Eindhoven": "Philips Stadion, Eindhoven",
    "Willem II": "Koning Willem II Stadion, Tilburg",
    "FC Anyang": "Anyang Stadium, Anyang", "FC Seoul": "Seoul World Cup Stadium, Seoul",
    "Gangwon FC": "Chuncheon Songam Stadium", "Gwangju FC": "Gwangju World Cup Stadium, Gwangju",
    "Jeju SK FC": "Jeju World Cup Stadium, Seogwipo", "Jeonbuk Hyundai Motors": "Jeonju World Cup Stadium, Jeonju",
    "Ulsan HD FC": "Ulsan Munsu Football Stadium, Ulsan",
    "Athletic Club": "San Mamés, Bilbao", "Atlético de Madrid": "Estadio Metropolitano, Madrid",
    "Celta Vigo": "Balaídos, Vigo", "FC Barcelona": "Camp Nou, Barcelona",
    "Getafe CF": "Coliseum, Getafe", "Racing Santander": "El Sardinero, Santander",
    "Racing de Santander": "El Sardinero, Santander", "Real Madrid": "Estadio Santiago Bernabéu, Madrid",
    "Real Sociedad": "Estadio de Anoeta, San Sebastián", "Villarreal CF": "Estadio de la Cerámica, Vila-real",
    "Benfica": "Estádio da Luz, Lisboa", "Braga": "Estádio Municipal de Braga",
    "FC Porto": "Estádio do Dragão, Porto", "Gil Vicente": "Estádio Cidade de Barcelos, Barcelos",
    "Sporting CP": "Estádio José Alvalade, Lisboa",
    "AS Monaco": "Stade Louis II, Monaco", "FC Lorient": "Stade du Moustoir, Lorient",
    "Lille OSC": "Decathlon Arena, Villeneuve-d'Ascq", "Olympique Lyonnais": "Groupama Stadium, Décines-Charpieu",
    "Paris Saint-Germain": "Parc des Princes, Paris", "RC Strasbourg Alsace": "Stade de la Meinau, Strasbourg",
    "Chicago Fire FC": "Soldier Field, Chicago", "Inter Miami CF": "Nu Stadium, Miami",
    "New England Revolution": "Gillette Stadium, Foxborough", "Orlando City SC": "Inter&Co Stadium, Orlando",
    "Philadelphia Union": "Subaru Park, Chester", "Red Bull New York": "Sports Illustrated Stadium, Harrison",
    "San Jose Earthquakes": "PayPal Park, San Jose", "Vancouver Whitecaps FC": "BC Place, Vancouver",
    "AFC Bournemouth": "Vitality Stadium, Bournemouth", "Aston Villa": "Villa Park, Birmingham",
    "Brighton & Hove Albion": "American Express Stadium, Falmer", "Coventry City": "Coventry Building Society Arena, Coventry",
    "Everton": "Hill Dickinson Stadium, Liverpool", "Fulham": "Craven Cottage, London", "Liverpool": "Anfield, Liverpool",
    "Nottingham Forest": "City Ground, Nottingham", "Tottenham Hotspur": "Tottenham Hotspur Stadium, London",
    "FK Crvena Zvezda": "Stadion Rajko Mitić, Beograd", "FK Radnički 1923": "Stadion Čika Dača, Kragujevac",
    "Bologna": "Stadio Renato Dall'Ara, Bologna", "Fiorentina": "Stadio Artemio Franchi, Firenze",
    "Frosinone": "Stadio Benito Stirpe, Frosinone", "Inter": "Stadio Giuseppe Meazza, Milano",
    "Milan": "Stadio Giuseppe Meazza, Milano", "Roma": "Stadio Olimpico, Roma",
}


def search(text):
    url = API + "?" + urllib.parse.urlencode({"q": text, "format": "jsonv2", "limit": 5, "accept-language": "en"})
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)


def km(a_lat, a_lng, b_lat, b_lng):
    r = math.pi / 180
    h = math.sin((b_lat - a_lat) * r / 2) ** 2 + math.cos(a_lat * r) * math.cos(b_lat * r) * math.sin((b_lng - a_lng) * r / 2) ** 2
    return 12742 * math.asin(min(1, math.sqrt(h)))


def main():
    every = "--all" in sys.argv
    scout = json.load(open(SCOUT, encoding="utf-8"))
    cities = {}
    for league in scout["leagues"]:
        for p in league["players"]:
            if p.get("club") and isinstance(p.get("lat"), (int, float)) and isinstance(p.get("lng"), (int, float)):
                cities.setdefault(p["club"], (p["lat"], p["lng"]))
    try:
        rows = json.load(open(OUT, encoding="utf-8"))
    except FileNotFoundError:
        rows = {}
    missing = {}
    for club in sorted(cities):
        if club in rows and not every:
            continue
        if club not in QUERIES:
            missing[club] = "no QUERIES entry (add the club's ground after checking it)"
            continue
        try:
            hits = search(QUERIES[club])
        except Exception as e:  # refused or throttled host: stop, add nothing unread
            print(f"STOPPED at {club}: {e!r}", file=sys.stderr)
            missing[club] = "network stopped before this club was read"
            break
        time.sleep(1.1)
        hit = next((h for h in hits if (h.get("category"), h.get("type")) in STADIUM_TYPES and h.get("name")), None)
        if not hit:
            missing[club] = f"OSM returned no stadium for '{QUERIES[club]}' ({[(h.get('category'), h.get('type'), h.get('name')) for h in hits][:3]})"
            continue
        lat, lng = float(hit["lat"]), float(hit["lon"])
        d = km(lat, lng, *cities[club])
        if d > MAX_KM:
            missing[club] = f"{hit['name']} is {d:.0f} km from the club's city in scout.json"
            continue
        rows[club] = {
            "stadium": hit["name"], "lat": round(lat, 5), "lng": round(lng, 5),
            "source": f"https://www.openstreetmap.org/{hit['osm_type']}/{hit['osm_id']}",
        }
        print(f"{club:26} {hit['name']:40} {hit['category']}={hit['type']:14} {d:5.1f} km  {rows[club]['source']}")
    with open(OUT, "w", encoding="utf-8") as fh:
        json.dump(dict(sorted(rows.items())), fh, ensure_ascii=False, indent=1)
        fh.write("\n")
    print(f"\n{len(rows)} rows in {OUT}; missing {len(missing)}")
    for club, why in sorted(missing.items()):
        print(f"MISSING {club}: {why}")


if __name__ == "__main__":
    main()
