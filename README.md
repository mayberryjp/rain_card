# Rain card

A Home Assistant card with current rain intensity, time since the last rain, and hourly peaks over the past 72 hours. Open `preview.html` in a browser to see it with sample data.

## Install

### HACS

1. In HACS, open the three-dot menu and select **Custom repositories**.
2. Add `https://github.com/mayberryjp/rain_card` as a **Dashboard** repository.
3. Find **Rain card** in HACS and download it.
4. In **Settings → Dashboards → Resources**, ensure `/hacsfiles/rain_card/rain-card.js` is listed as a **JavaScript module**. Add it if needed. If switching from a manual installation, remove the old `/local/rain-card.js` resource to avoid loading the card twice.
5. Reload the dashboard and add the card using the configuration below.

After a GitHub update, use HACS to download or redownload the updated version, then reload the dashboard. **Update information** alone does not download the files. If releases are used, select the default branch when you want changes that are not in the latest release.

### Manual

1. Copy `rain-card.js` to `/config/www/` in Home Assistant.
2. Go to **Settings → Dashboards → Resources** and add `/local/rain-card.js` as a **JavaScript module**.
3. Add the card using the configuration below.

## Configuration

Add a **Manual** card. Replace the entity IDs with yours, from **Developer Tools → States**.

```yaml
type: custom:rain-card
intensity_entity: sensor.YOUR_RAIN_RATE       # mm/h or in/h
last_rain_entity: sensor.YOUR_LAST_RAIN       # optional, a timestamp sensor
today_entity: sensor.YOUR_DAILY_RAIN          # optional
hours: 72                                     # optional, 1 to 168
```

The rain total is estimated from intensity readings, so it can differ from your rain gauge. History only goes back as far as the Home Assistant recorder keeps it.
