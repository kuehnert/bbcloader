// Checks which public IP / country the container's traffic leaves from
// (i.e. whether the VPN is up and points to the UK).
const CHECK_URL = process.env.PUBLIC_IP_URL || 'https://ipinfo.io/json';
const MAX_AGE = 5 * 60 * 1000;

let cache = { ip: null, country: null, checkedAt: 0, error: null };

const checkPublicIP = async (force = false) => {
  if (!force && Date.now() - cache.checkedAt < MAX_AGE) {
    return cache;
  }

  try {
    const res = await fetch(CHECK_URL, { signal: AbortSignal.timeout(10000) });
    const { ip, country } = await res.json();
    cache = { ip, country, checkedAt: Date.now(), error: null };
  } catch (error) {
    // no internet, e.g. VPN down and kill switch active
    cache = { ip: null, country: null, checkedAt: Date.now(), error: error.message };
  }

  return cache;
};

// REQUIRE_COUNTRY (e.g. "GB" or "GB,IE"): only download when traffic leaves from one of these countries
const allowedCountries = () => (process.env.REQUIRE_COUNTRY || '')
  .toUpperCase().split(',').map((c) => c.trim()).filter(Boolean);

const countryOk = async () => {
  const allowed = allowedCountries();
  if (allowed.length === 0) return true;
  const { country } = await checkPublicIP(true);
  return allowed.includes(country);
};

module.exports = { checkPublicIP, countryOk };
