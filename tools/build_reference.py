"""Write test/reference.json: positions from Skyfield and JPL's DE421 ephemeris.

This is the independent source that SPEC.md asks for: none of its code or data
is used by the app. Usage: pip install skyfield skyfield-data, then run it.
"""
import json, pathlib
from skyfield.api import Loader, Star, load_file, wgs84, load
from skyfield_data import get_skyfield_data_path

eph = load_file(str(pathlib.Path(get_skyfield_data_path()) / "de421.bsp"))
ts = load.timescale(builtin=True)
stars = {  # Hipparcos catalogue: RA hours, Dec degrees at J2000
    "Sirius": (6.7524769, -16.716116), "Vega": (18.6156490, 38.783689),
    "Polaris": (2.5303010, 89.264109), "Betelgeuse": (5.9195293, 7.407064),
    "Canopus": (6.3991972, -52.695661),
}
bodies = {"Sun": "sun", "Moon": "moon", "Venus": "venus", "Mars": "mars",
          "Jupiter": "jupiter barycenter", "Saturn": "saturn barycenter"}
places = {"Charlottetown": (46.238, -63.131), "Sydney": (-33.869, 151.209)}
cases = []
for when in ((2026, 12, 30, 2, 0), (2027, 7, 1, 11, 30)):
    t = ts.utc(*when)
    for place, (lat, lon) in places.items():
        obs = (eph["earth"] + wgs84.latlon(lat, lon)).at(t)
        got = {}
        for name, (ra, dec) in stars.items():
            alt, az, _ = obs.observe(Star(ra_hours=ra, dec_degrees=dec)).apparent().altaz()
            got[name] = [round(alt.degrees, 4), round(az.degrees, 4)]
        for name, key in bodies.items():
            alt, az, _ = obs.observe(eph[key]).apparent().altaz()
            got[name] = [round(alt.degrees, 4), round(az.degrees, 4)]
        cases.append({"utc": "%04d-%02d-%02dT%02d:%02d:00Z" % when, "place": place, "lat": lat, "lon": lon, "altaz": got})
out = pathlib.Path(__file__).resolve().parent.parent / "test" / "reference.json"
out.write_text(json.dumps(cases, indent=1) + "\n")
print(len(cases), "cases")
