(() => {
  const toMmPerHour = (value, unit) => unit === "mm/h" ? value : unit === "in/h" ? value * 25.4 : null;

  // Upper bound in mm/h, label, colour and number of raindrops for each intensity.
  const BANDS = [[2.5, "Light rain", "#7cc4f0", 7], [7.6, "Moderate rain", "#3d8fd1", 12], [50, "Heavy rain", "#f0a030", 20], [Infinity, "Violent rain", "#db4437", 28]];
  const band = (rate) => BANDS.find(([limit]) => rate < limit);
  const rateText = (rate) => `${Number(rate.toFixed(2))} mm/h`;

  const duration = (ms) => {
    const minutes = Math.round(ms / 60000);
    if (minutes < 60) return `${minutes} min`;
    if (minutes < 1440) return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
    return `${Math.floor(minutes / 1440)} d ${Math.floor(minutes % 1440 / 60)} h`;
  };

  const moment = (ms) => new Date(ms).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" });

  // Each history sample holds until the next one. Peaks are kept per clock hour.
  const summarize = (samples, start, end, unit) => {
    const hours = new Array(Math.ceil((end - start) / 3600000)).fill(0);
    let peak = null;
    let wet = 0;
    let total = 0;
    let covered = false;
    samples.forEach((sample, i) => {
      const raw = typeof sample.s === "string" && sample.s.trim() ? Number(sample.s) : NaN;
      const value = Number.isFinite(raw) ? toMmPerHour(raw, unit) : null;
      const from = Math.max(start, sample.lu * 1000);
      const to = Math.min(end, i + 1 < samples.length ? samples[i + 1].lu * 1000 : end);
      if (value === null || to < from) return;
      covered = true;
      if (value <= 0) return;
      if (!peak || value > peak.value) peak = { value, from };
      wet += to - from;
      total += value * (to - from) / 3600000;
      for (let h = Math.floor((from - start) / 3600000); h < hours.length && start + h * 3600000 < to; h++) {
        hours[h] = Math.max(hours[h], value);
      }
    });
    return { hours, peak, wet, total, covered, start, end };
  };

  class RainCard extends HTMLElement {
    setConfig(config) {
      if (typeof config.intensity_entity !== "string" || !config.intensity_entity.trim()) {
        throw new Error("intensity_entity is required");
      }
      const merged = { title: "Rain", hours: 72, ...config };
      if (!Number.isInteger(merged.hours) || merged.hours < 1 || merged.hours > 168) {
        throw new Error("hours must be a whole number from 1 to 168");
      }
      this._config = merged;
      this._request = (this._request || 0) + 1;
      this._history = null;
      this._historyError = false;
      this._fetchedAt = 0;
      this._loading = false;
      this._unit = null;
      this._seen = null;
      if (this._hass) this.hass = this._hass;
    }

    set hass(hass) {
      this._hass = hass;
      if (!this._config) return;
      const c = this._config;
      const seen = [c.intensity_entity, c.last_rain_entity, c.today_entity].map((id) => hass.states[id]);
      // The timed redraw keeps the "Dry for" time current.
      if (!this._seen || Date.now() - this._renderedAt > 30000 || seen.some((state, i) => state !== this._seen[i])) {
        this._seen = seen;
        this._render();
      }
      if (!this._loading && Date.now() - this._fetchedAt > 60000) this._load();
    }

    getCardSize() {
      return 6;
    }

    async _load() {
      const request = this._request;
      const id = this._config.intensity_entity;
      const end = Date.now();
      const hourStart = new Date(end);
      hourStart.setMinutes(0, 0, 0);
      const start = hourStart.getTime() - (this._config.hours - 1) * 3600000;
      this._loading = true;
      this._fetchedAt = end;
      let samples = null;
      try {
        const result = await this._hass.callWS({
          type: "history/history_during_period",
          start_time: new Date(start).toISOString(),
          end_time: new Date(end).toISOString(),
          entity_ids: [id],
          minimal_response: true,
          no_attributes: true,
          significant_changes_only: false,
        });
        samples = result[id] || [];
      } catch (error) {
        console.error("rain-card: history request failed", error);
      }
      if (request !== this._request) return;
      this._loading = false;
      this._historyError = samples === null;
      if (samples) this._history = { samples, start, end };
      this._render();
    }

    _build() {
      this.attachShadow({ mode: "open" });
      this.shadowRoot.innerHTML = `
        <style>
          :host { display:block; container-type:inline-size; font-family:var(--paper-font-body1_-_font-family, Roboto, sans-serif); --muted:var(--secondary-text-color, #666); --line:var(--divider-color, #ddd); }
          * { box-sizing:border-box; }
          ha-card { display:block; overflow:hidden; color:var(--primary-text-color, #212121);
            background:var(--ha-card-background, var(--card-background-color, #fff));
            border:var(--ha-card-border-width, 1px) solid var(--ha-card-border-color, var(--divider-color, #ddd));
            border-radius:var(--ha-card-border-radius, 12px); box-shadow:var(--ha-card-box-shadow, none); }
          .header { display:flex; justify-content:space-between; align-items:center; gap:12px; padding:14px 14px 6px; }
          h2 { font-size:20px; font-weight:400; margin:0; }
          .note { font-size:12px; color:var(--muted); text-align:right; }
          .top { display:flex; justify-content:space-between; align-items:center; gap:8px; padding:0 14px; }
          .rate { font-size:42px; line-height:1.15; }
          .rate small { font-size:16px; color:var(--muted); }
          .since { font-size:14px; margin-top:2px; }
          .last { font-size:12px; color:var(--muted); margin-top:3px; }
          .sky { width:120px; height:96px; flex:none; }
          .drop { stroke-width:2.5; stroke-linecap:round; animation:fall 1s linear infinite; }
          @keyframes fall { from { transform:translateY(-6px); opacity:0; } 30% { opacity:1; } to { transform:translateY(34px); opacity:0; } }
          @media (prefers-reduced-motion:reduce) { .drop { animation:none; } }
          .chart { position:relative; height:96px; margin:14px 14px 0; }
          .chart svg { display:block; width:100%; height:100%; }
          .scale { position:absolute; top:-12px; right:0; font-size:10px; color:var(--muted); }
          .message { position:absolute; inset:0; display:flex; align-items:center; justify-content:center; font-size:12px; color:var(--muted); }
          .days { position:relative; height:24px; margin:0 14px; font-size:10px; color:var(--muted); }
          .days span { position:absolute; top:5px; }
          .stats { display:grid; grid-template-columns:repeat(2,minmax(0, 1fr)); gap:0 16px; padding:3px 14px; border-top:1px solid var(--line); }
          .stats div { display:flex; justify-content:space-between; align-items:baseline; gap:8px; padding:8px 0; font-size:12px; }
          .stats span { color:var(--muted); }
          .stats b { text-align:right; }
          [hidden] { display:none !important; }
          @container (max-width:360px) { .stats { grid-template-columns:1fr; } .sky { width:90px; } }
        </style>
        <ha-card>
          <div class="header"><h2></h2><div class="note"></div></div>
          <div class="top">
            <div><div class="rate"></div><div class="since"></div><div class="last"></div></div>
            <svg class="sky" viewBox="0 0 120 96" aria-hidden="true"></svg>
          </div>
          <div class="chart"><span class="scale"></span><svg viewBox="0 0 400 96" preserveAspectRatio="none" role="img"></svg><div class="message"></div></div>
          <div class="days"></div>
          <div class="stats">
            <div><span>Peak</span><b id="peak"></b></div>
            <div><span>Time raining</span><b id="wet"></b></div>
            <div><span>Approx. total</span><b id="total"></b></div>
            <div id="today-item"><span>Today</span><b id="today"></b></div>
          </div>
        </ha-card>`;
    }

    _text(selector, value) {
      this.shadowRoot.querySelector(selector).textContent = value;
    }

    _render() {
      if (!this.shadowRoot) this._build();
      this._renderedAt = Date.now();
      const config = this._config;
      const root = this.shadowRoot;
      const entity = this._hass.states[config.intensity_entity];
      const raw = entity?.state?.trim() ? Number(entity.state) : NaN;
      const rate = Number.isFinite(raw) ? toMmPerHour(raw, entity.attributes.unit_of_measurement) : null;
      // History has no attributes, and an unavailable sensor loses its unit.
      this._unit = entity?.attributes.unit_of_measurement || this._unit;
      const raining = rate !== null && rate > 0;
      const lastRain = Date.parse(this._hass.states[config.last_rain_entity]?.state);

      this._text("h2", config.title);
      this._text(".note", rate === null ? "Unavailable" : raining ? band(rate)[1] : "Dry");
      const rateElement = root.querySelector(".rate");
      rateElement.textContent = rate === null ? "—" : String(Number(rate.toFixed(2)));
      rateElement.insertAdjacentHTML("beforeend", " <small>mm/h</small>");
      this._text(".since", raining ? "Raining now" : rate !== null && Number.isFinite(lastRain) ? `Dry for ${duration(Date.now() - lastRain)}` : "");
      this._text(".last", Number.isFinite(lastRain)
        ? `Last rain ${new Date(lastRain).toLocaleString([], { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}`
        : "");

      root.querySelector("#today-item").hidden = !config.today_entity;
      if (config.today_entity) {
        const today = this._hass.states[config.today_entity];
        const valid = today?.state?.trim() && Number.isFinite(Number(today.state));
        this._text("#today", valid ? `${today.state} ${today.attributes.unit_of_measurement || ""}` : "—");
      }

      this._renderSky(rate);
      this._renderChart();
    }

    _renderSky(rate) {
      const drops = rate > 0 ? band(rate)[3] : 0;
      const key = `${rate === null}:${drops}`;
      // Rebuilding restarts the animation, so only do it when the look changes.
      if (key === this._sky) return;
      this._sky = key;
      const sun = rate === 0 ? `<circle cx="82" cy="24" r="17" style="fill:var(--warning-color, #ffa600)"/>` : "";
      const cloud = `<path d="M34 52a15 15 0 0 1 2-30 22 22 0 0 1 41-4 17 17 0 0 1 10 34Z" style="fill:var(--muted)" opacity="${drops ? 0.7 : 0.35}"/>`;
      let rain = "";
      for (let i = 0; i < drops; i++) {
        const x = 30 + (i * 23) % 64;
        const delay = -((i * 0.37) % 1).toFixed(2);
        rain += `<path class="drop" d="M${x} ${56 + (i % 3) * 3}l-2 7" stroke="${band(rate)[2]}" style="animation-delay:${delay}s; animation-duration:${drops > 15 ? 0.6 : 0.9}s"/>`;
      }
      this.shadowRoot.querySelector(".sky").innerHTML = sun + cloud + rain;
    }

    _renderChart() {
      const root = this.shadowRoot;
      if (this._history && this._unit && (this._history !== this._summarized || this._unit !== this._summaryUnit)) {
        const { samples, start, end } = this._history;
        this._summary = summarize(samples, start, end, this._unit);
        this._summarized = this._history;
        this._summaryUnit = this._unit;
      }
      const summary = this._history && this._unit ? this._summary : null;
      const hasData = Boolean(summary?.covered);
      const peak = hasData ? summary.peak : null;

      this._text(".message", hasData ? ""
        : this._historyError || (this._history && !this._unit) ? "History unavailable"
        : this._history ? "No history" : "Loading history…");
      this._text("#peak", !hasData ? "—" : peak ? `${rateText(peak.value)}, ${moment(peak.from)}` : "None");
      this._text("#wet", hasData ? duration(summary.wet) : "—");
      this._text("#total", hasData ? `${summary.total.toFixed(1)} mm` : "—");

      const max = Math.max(2.5, peak ? peak.value : 0);
      this._text(".scale", hasData ? rateText(max) : "");
      let shapes = `<path d="M0 95H400" style="stroke:var(--line)" vector-effect="non-scaling-stroke"/>`;
      let labels = "";
      if (hasData) {
        const { start, end, hours } = summary;
        const x = (time) => (time - start) / (end - start) * 400;
        const midnight = new Date(start);
        midnight.setHours(24, 0, 0, 0);
        for (; midnight < end; midnight.setDate(midnight.getDate() + 1)) {
          shapes += `<path d="M${x(midnight)} 0V96" style="stroke:var(--line)" stroke-dasharray="3 3" vector-effect="non-scaling-stroke"/>`;
          if (x(midnight) < 370) labels += `<span style="left:${x(midnight) / 4}%">${midnight.toLocaleDateString([], { weekday: "short" })}</span>`;
        }
        hours.forEach((high, i) => {
          if (!high) return;
          const from = start + i * 3600000;
          const height = Math.max(2, high / max * 92);
          const width = Math.max(1, x(Math.min(end, from + 3600000)) - x(from) - 0.8);
          shapes += `<rect x="${x(from) + 0.4}" y="${95 - height}" width="${width}" height="${height}" fill="${band(high)[2]}"><title>${moment(from)}: up to ${rateText(high)}</title></rect>`;
        });
      }
      const svg = root.querySelector(".chart svg");
      svg.setAttribute("aria-label", `Rain intensity over ${this._config.hours} hours${peak ? `, peak ${rateText(peak.value)}` : ""}`);
      if (shapes !== this._chart) {
        this._chart = shapes;
        svg.innerHTML = shapes;
        root.querySelector(".days").innerHTML = labels;
      }
    }
  }

  if (!customElements.get("rain-card")) {
    customElements.define("rain-card", RainCard);
    window.customCards = window.customCards || [];
    window.customCards.push({ type: "rain-card", name: "Rain card" });
  }
})();
