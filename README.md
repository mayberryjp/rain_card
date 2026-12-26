# Rain card

A Home Assistant card with current rain intensity, time since the last rain, and hourly peaks over the past 72 hours. Open `preview.html` in a browser to see it with sample data.

## Install

1. Copy `rain-card.js` to `/config/www/` in Home Assistant.
2. Go to **Settings → Dashboards → Resources** and add `/local/rain-card.js` as a **JavaScript module**.
3. Add a **Manual** card. Replace the entity IDs with yours, from **Developer Tools → States**.

```yaml
type: custom:rain-card
intensity_entity: sensor.YOUR_RAIN_RATE       # mm/h or in/h
last_rain_entity: sensor.YOUR_LAST_RAIN       # optional, a timestamp sensor
today_entity: sensor.YOUR_DAILY_RAIN          # optional
hours: 72                                     # optional, 1 to 168
```

The rain total is estimated from intensity readings, so it can differ from your rain gauge. History only goes back as far as the Home Assistant recorder keeps it.
