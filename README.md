# Malam Santai Bersama Bella Astillah: booking site

This is the live booking site for **Monday, 7 December 2026, 6 PM** at Kopi Saigon X Nasi Kak Wok Jeeharris, Ranau.

## What it does

**Customer side** (Malay), at `https://your-address/`:
1. The customer picks **Santai (RM35/person)**, **Premium (RM50/person)** or **Meja VIP (RM280/table of 5, only 4 tables)**. Live counters show how many seats are left.
2. The customer fills in their name and phone, then picks **1 Nasi Kak Wok + 1 drink for each guest**. A "copy to all guests" button saves time for groups.
3. The customer pays with the DuitNow QR (there is a "Simpan QR" button so phone users can scan it from their gallery) and uploads the receipt.
4. **The system gives the seat or table numbers straight away.** The order is first come, first served, and groups sit side by side where possible. Customers can never pick a seat.
5. The customer lands on their own **ticket page** showing the booking ID, seat numbers, menu and status. The page updates itself from *Menunggu semakan bayaran* (waiting for payment check) to *Disahkan* (confirmed) once you approve the payment.
6. Customers can look up their booking any time with their booking ID and phone number.

**Your side** (English), at `https://your-address/admin`:
- **Bookings**: check each receipt, then press **Confirm & send e-voucher** or **Reject**. Rejecting a booking frees its seats automatically.
  - When you press Confirm, WhatsApp opens with the customer's chat and a ready-written message: booking ID, seats, amount and the link to their **e-voucher**. Just press **Send**.
  - The customer's ticket page then becomes the **e-voucher** by itself. It shows a "DISAHKAN" stamp, the booking ID, seats or tables, and a food & drink coupon line for every seat with a tick box for your staff. They can save it to their gallery or share it.
  - **⬇ Voucher image** downloads the voucher picture, so you can also attach it in WhatsApp yourself.
  - **📤 Send e-voucher (WhatsApp)** sends the message again any time.
- **Upgrades and package changes**:
  - **Customer upgrade (automatic):** on a confirmed e-voucher, the customer taps **⬆ Naik taraf / tambah orang**, picks the new package or number of people, chooses food for any new guests, pays **only the balance** and uploads the top-up receipt. They get their new seats or table straight away (old seats are freed) and the booking shows **Pending + UPGRADE** in admin.
    - Top-up is real → press **✓ Confirm top-up & send e-voucher**.
    - Top-up is fake or missing → press **↩ Undo last package change (top-up not received)**. They go back to their original paid package and seats, if those are still free; if not, the system gives them new ones.
  - **You change it (any direction):** press **⇅ Change package / people** on any booking. It shows the new total, the amount already paid and the balance owed (or refund due). Tick "already received" if they paid you directly.
  - Upgrades need the new total to be higher than what they already paid. Downgrades are done by you in admin (refund handled outside the system).
  - Every booking shows **Total · Paid · Balance**, all top-up receipts, and a history of package changes. The CSV export includes a Paid column.
- **Seat map**: shows who sits where. Only you can see it.
- **Kitchen summary**: total count of each food and drink to prepare.
- **+ Add booking**: enter WhatsApp, phone or walk-in bookings. Seats are assigned the same way as online bookings.
- **Change seats** lets you move a group by hand, for example to sit families together.
- **Check in** marks a guest as arrived on the night.
- **Export CSV** opens in Excel with every booking.
- **Close bookings** stops online bookings at any time. Online bookings also close automatically at **5 PM on 7 Dec** (you can change this in `config.js`).
- Optional **Telegram alert** for every new booking, using the same kind of bot as your Ops app.

### Seat numbers (seat plan 7 Dec)
| Package | Seats | Areas |
|---|---|---|
| Santai (68) | S01–S68 | Santai 1 = S01–S24, Santai 2 = S25–S48 (6 per row), Santai 3 beside the shop = S49–S68 (10 per row) |
| Premium (74) | P01–P74 | Premium 1 = P01–P18, Premium 2 = P19–P36, kaki lima = P37–P44, beside the shop = P45–P74 |
| VIP (11 tables) | V1–V11 | V1–V3 kaki lima facing Bella, V4–V9 inside the shop, V10–V11 beside the shop; 5 people per table |

Seats added on 7 Dec (S49–S68, P33–P74, V5–V11) were added without renumbering. Every booking made before keeps its seat number.

A booking that is waiting for its payment check still **holds** its seats, so nobody can double-book them. If someone uploads a fake or wrong receipt, press **Reject** and the seats become free again.

---

## Going live on DigitalOcean (about 20 minutes)

This uses a **$6/month Droplet**, which is a small server. Keep it for this event and delete it afterwards. A Droplet is used instead of App Platform because App Platform wipes uploaded files on every redeploy, which would lose your receipts and bookings.

### 1. Create the Droplet
DigitalOcean → **Create → Droplets** →
- Region: **Singapore**
- Image: **Ubuntu 24.04 LTS**
- Size: **Basic → Regular → $6/mo**
- Authentication: **Password** (choose a strong root password)
- Create it, then copy its **IP address** (example: `128.199.10.20`).

### 2. Put the code on GitHub
Create a new repo, for example `harris-Jeeharris/bella-booking`, and upload everything in this folder **except** the `data` folder.
(A public repo is fine. There are no passwords in the code; the admin password only lives on the server. If you make the repo private, you will need a GitHub access token in step 4.)

### 3. Open the Droplet console
In the Droplet page, click **Console**. Paste these lines one block at a time:

```bash
apt update && apt -y upgrade
curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
apt install -y nodejs git debian-keyring debian-archive-keyring apt-transport-https
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | tee /etc/apt/sources.list.d/caddy-stable.list
apt update && apt install -y caddy
node --version   # must show v22 or newer
```

### 4. Install the booking app
```bash
git clone https://github.com/harris-Jeeharris/bella-booking.git /opt/bella
useradd -r -s /usr/sbin/nologin bella
mkdir -p /opt/bella/data && chown -R bella:bella /opt/bella
cp /opt/bella/deploy/env.example /opt/bella/.env
nano /opt/bella/.env
```
In the editor:
- `ADMIN_PASSWORD=`: your admin password (make it strong).
- `PUBLIC_URL=`: your site address from step 5, for example `https://128-199-10-20.sslip.io`.
- Save with **Ctrl+O**, press **Enter**, then exit with **Ctrl+X**.

```bash
chmod 600 /opt/bella/.env && chown bella:bella /opt/bella/.env
cp /opt/bella/deploy/bella.service /etc/systemd/system/
systemctl daemon-reload && systemctl enable --now bella
systemctl status bella --no-pager   # should say "active (running)"
```

### 5. Turn on HTTPS (the padlock)
**No domain?** Use a free sslip.io address. Take your IP, change the dots to dashes, and add `.sslip.io`:
`128.199.10.20` becomes **`128-199-10-20.sslip.io`**

**Have a domain?** Add an **A record**, for example `tempah` pointing to your Droplet IP. Your address is then `tempah.yourdomain.com`.

```bash
cp /opt/bella/deploy/Caddyfile /etc/caddy/Caddyfile
nano /etc/caddy/Caddyfile        # replace YOUR-ADDRESS-HERE with your address
systemctl restart caddy
ufw allow OpenSSH && ufw allow 80 && ufw allow 443 && ufw --force enable
```
Open `https://your-address` in your phone browser. The booking page should load with the padlock.

### 6. Test, then clear the test data
Make one test booking with any screenshot as the receipt. Then open `/admin`, log in, and try **Confirm** and **Reject**. When you are happy with it, clear the test bookings:
```bash
systemctl stop bella && rm -f /opt/bella/data/bookings.db* && systemctl start bella
```
Now share the link on WhatsApp, Instagram and TikTok.

### Optional: Telegram alert for new bookings
1. In Telegram, message **@BotFather**, send `/newbot`, and copy the token.
2. Send any message to your new bot. Then open `https://api.telegram.org/bot<TOKEN>/getUpdates` and copy the `chat` → `id` value.
3. Put both values in `/opt/bella/.env` (`TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`), then run `systemctl restart bella`.

---

## Changing things later
- **Prices, seats, menu, WhatsApp number, closing time**: edit `config.js`, then run `cd /opt/bella && git pull && systemctl restart bella` (or edit the file directly on the server with `nano`).
- **Pictures** (poster, menus, QR, logos) are in `public/img/`. Keep the same file names.
- **Backup**: press **Export CSV** in the admin page. The full database, including receipts, is `/opt/bella/data/bookings.db`.
- **After the event**: download the CSV, then destroy the Droplet so you stop paying for it.

## Running it on a computer (for a quick look)
You need Node.js 22.5 or newer:
```bash
ADMIN_PASSWORD=test1234 node server.js
```
Then open http://localhost:3000 and http://localhost:3000/admin.
