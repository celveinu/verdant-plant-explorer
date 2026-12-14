// Pre-warm the cache so demo topics open instantly (zero AI risk on stage).
// Usage:  node seed.mjs https://YOUR-PROJECT.supabase.co YOUR_ANON_KEY
// Node 18+. Edit TOPICS to taste. Takes a few minutes; run it the day before the demo.

const [url, key] = process.argv.slice(2);
if (!url || !key) { console.error("Usage: node seed.mjs <SUPABASE_URL> <ANON_KEY>"); process.exit(1); }

const TOPICS = [
  "How do mangroves protect coastlines?", "Photosynthesis explained", "Carnivorous plants",
  "Deforestation in the Amazon", "How do bees help plants?", "Vertical farming",
  "Coral reefs and climate change", "Medicinal plants of India", "Soil health and composting",
  "Urban forests and heat islands", "Seed banks and biodiversity", "Microplastics in soil",
];

const headers = { apikey: key, "Content-Type": "application/json" };
if (key.startsWith("eyJ")) headers.Authorization = "Bearer " + key;

for (const topic of TOPICS) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const r = await fetch(`${url}/functions/v1/generate-presentation-v2`, { method: "POST", headers, body: JSON.stringify({ topic }) });
      const d = await r.json().catch(() => ({}));
      if (r.ok) { console.log(`ok   ${d.cached ? "(cached)" : "(new)   "} ${topic}`); break; }
      console.log(`retry ${attempt} ${topic}: ${d.message || r.status}`);
    } catch (e) { console.log(`retry ${attempt} ${topic}: ${e.message}`); }
    await new Promise((res) => setTimeout(res, 4000 * attempt));
  }
  await new Promise((res) => setTimeout(res, 3000)); // be gentle with rate limits
}
console.log("done");
