import urllib.request, urllib.parse, os, time

prompt = (
    "Minimal modern app icon logo for an AI API brand, stylized young male head "
    "wearing an iconic center-parted black hairstyle, two symmetrical sweeping hair lobes "
    "with a clean middle part, no face details, glossy glassmorphism, deep navy and cyan-to-violet "
    "aurora gradient background, soft neon rim light, rounded square app icon, centered symmetric "
    "composition, ultra clean vector illustration, premium tech aesthetic, no text, no watermark, "
    "high quality, crisp edges"
)
q = urllib.parse.quote(prompt)
for seed in [42, 7, 2026, 88]:
    url = f"https://image.pollinations.ai/prompt/{q}?width=1024&height=1024&nologo=true&seed={seed}&model=flux"
    out = rf"D:\dsh\ai-platform\ops\logo-raw-{seed}.png"
    try:
        print("downloading", seed, flush=True)
        urllib.request.urlretrieve(url, out)
        print("saved", out, os.path.getsize(out), flush=True)
        break
    except Exception as e:
        print("failed", seed, e, flush=True)
        time.sleep(2)
