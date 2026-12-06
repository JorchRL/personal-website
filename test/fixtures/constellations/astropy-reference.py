# Reference values for test/constellations.test.ts, from astropy (version in
# the JSON): bright stars' altitude and azimuth (ICRS to AltAz, no refraction),
# Greenwich mean sidereal time (IAU 1982) and the Sun, Moon and planets
# (astropy's built-in ephemeris) for a few places and instants. The star
# positions are d3-celestial's J2000 values, the same the catalogue holds.
#
#   python -m venv venv && venv/bin/pip install astropy
#   venv/bin/python astropy-reference.py <path to d3-celestial data/stars.8.json> > astropy-reference.json

import json, sys
from astropy.utils import iers
iers.conf.auto_download = False
iers.conf.auto_max_age = None
from astropy.time import Time
from astropy.coordinates import SkyCoord, EarthLocation, AltAz, get_body, solar_system_ephemeris
import astropy.units as u
import warnings
warnings.filterwarnings("ignore")

d3 = json.load(open(sys.argv[1]))
pos = {f['id']: f['geometry']['coordinates'] for f in d3['features']}
def radec(hip):
    lon, lat = pos[hip]
    return (lon + 360 if lon < 0 else lon), lat

out = {"stars": [], "gmst": [], "bodies": []}
cases = [
    ("Mexico City", 19.4326, -99.1332, "2026-01-15T05:00:00", [32349, 27989, 24436, 11767, 30438, 21421, 24608, 37279]),
    ("London", 51.5074, -0.1278, "2026-07-15T22:00:00", [91262, 102098, 97649, 69673, 80763, 11767]),
    ("Sydney", -33.8688, 151.2093, "2025-04-01T12:00:00", [60718, 71683, 68702, 30438, 80763]),
]
for name, lat, lon, t, hips in cases:
    loc = EarthLocation(lat=lat * u.deg, lon=lon * u.deg, height=0 * u.m)
    time = Time(t, scale="utc")
    frame = AltAz(obstime=time, location=loc, pressure=0 * u.hPa)
    for hip in hips:
        ra, dec = radec(hip)
        c = SkyCoord(ra=ra * u.deg, dec=dec * u.deg, frame="icrs").transform_to(frame)
        out["stars"].append({"place": name, "lat": lat, "lon": lon, "utc": t + "Z", "hip": hip, "ra": ra, "dec": dec,
                             "alt": round(c.alt.deg, 5), "az": round(c.az.deg, 5)})

for t in ["1987-04-10T00:00:00", "1987-04-10T19:21:00", "2000-01-01T12:00:00", "2026-01-15T05:00:00", "2031-09-09T03:30:00"]:
    time = Time(t, scale="utc")
    time.delta_ut1_utc = 0
    out["gmst"].append({"utc": t + "Z", "gmstDeg": round(time.sidereal_time("mean", "greenwich", model="IAU1982").deg, 7)})

with solar_system_ephemeris.set("builtin"):
    for name, lat, lon, t in [("Mexico City", 19.4326, -99.1332, "2026-01-15T05:00:00"),
                               ("Mexico City", 19.4326, -99.1332, "2026-03-20T18:00:00"),
                               ("London", 51.5074, -0.1278, "2025-06-01T12:00:00"),
                               ("Sydney", -33.8688, 151.2093, "2030-10-10T00:00:00")]:
        loc = EarthLocation(lat=lat * u.deg, lon=lon * u.deg, height=0 * u.m)
        time = Time(t, scale="utc")
        frame = AltAz(obstime=time, location=loc, pressure=0 * u.hPa)
        for body in ["sun", "moon", "mercury", "venus", "mars", "jupiter", "saturn"]:
            c = get_body(body, time, loc).transform_to(frame)
            out["bodies"].append({"place": name, "lat": lat, "lon": lon, "utc": t + "Z", "body": body,
                                  "alt": round(c.alt.deg, 5), "az": round(c.az.deg, 5)})

import astropy
out["astropy"] = astropy.__version__
print(json.dumps(out, indent=1))
