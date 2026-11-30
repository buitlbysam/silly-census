class TimeZoneElement extends HTMLElement {
  static _loggedWarnings = new Set();

  static get observedAttributes() {
    return ['time', 'datetime', 'data-timezone', 'timezone', 'format'];
  }

  constructor() {
    super();
    this._rawTemplate = null;
    this._timer = null;
    this._initialized = false;
  }

  connectedCallback() {
    setTimeout(() => {
      if (!this._rawTemplate) {
        this._rawTemplate = this.getAttribute('format') || this.innerHTML.trim();
      }
      this._initialized = true;
      this.render();
      this.startAutoUpdate();
    }, 0);
  }

  disconnectedCallback() {
    this.stopAutoUpdate();
  }

  attributeChangedCallback(name, oldValue, newValue) {
    if (oldValue !== newValue) {
      if (name === 'format') this._rawTemplate = newValue;
      if (this._initialized) {
        this.render();
      }
    }
  }

  startAutoUpdate() {
    this.stopAutoUpdate();
    const pattern = this._rawTemplate || '';
    if (pattern.includes('$') || pattern.includes('[') || pattern.includes('%s') || pattern.includes('%e')) {
      this._timer = setInterval(() => this.render(), 1000);
    }
  }

  stopAutoUpdate() {
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
  }

  static getOrdinal(n) {
    const num = parseInt(n, 10);
    if (isNaN(num)) return n;
    const j = num % 10, k = num % 100;
    if (k >= 11 && k <= 13) return num + "th";
    if (j === 1) return num + "st";
    if (j === 2) return num + "nd";
    if (j === 3) return num + "rd";
    return num + "th";
  }

  static getWeekNumber(wallClockDate) {
    const date = new Date(Date.UTC(wallClockDate.getFullYear(), wallClockDate.getMonth(), wallClockDate.getDate()));
    const dayNum = date.getUTCDay() || 7;
    date.setUTCDate(date.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
    return Math.ceil((((date - yearStart) / 86400000) + 1) / 7);
  }

  static getDayOfYear(wallClockDate) {
    const start = new Date(wallClockDate.getFullYear(), 0, 0);
    const diff = wallClockDate - start;
    return Math.floor(diff / 86400000);
  }

  _validateTz(timeZone) {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone }).format();
      return timeZone;
    } catch (e) {
      if (!TimeZoneElement._loggedWarnings.has(timeZone)) {
        console.warn(`[<time-zone>] Invalid timezone "${timeZone}". Defaulted to UTC.`);
        TimeZoneElement._loggedWarnings.add(timeZone);
      }
      return 'UTC';
    }
  }

  _getWallClockDate(rawDate, timeZone) {
    const activeTz = this._validateTz(timeZone);
    let map24 = {};

    const parts24 = new Intl.DateTimeFormat('en-US', {
      timeZone: activeTz, hourCycle: 'h23',
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
      weekday: 'long'
    }).formatToParts(rawDate);
    parts24.forEach(p => map24[p.type] = p.value);

    const tzYear = parseInt(map24.year, 10);
    const tzMonth = parseInt(map24.month, 10) - 1;
    const tzDay = parseInt(map24.day, 10);
    let hr24 = parseInt(map24.hour, 10);
    if (hr24 === 24) hr24 = 0;
    const min = parseInt(map24.minute, 10);
    const sec = parseInt(map24.second, 10);

    return {
      activeTz,
      map24,
      tzYear,
      tzMonth,
      tzDay,
      hr24,
      min,
      sec,
      wallClockAsUtc: new Date(Date.UTC(tzYear, tzMonth, tzDay, hr24, min, sec))
    };
  }

  render() {
    let attrTime = this.getAttribute('time') || this.getAttribute('datetime');
    
    // Default to current local time if no time or datetime attribute is specified
    if (!attrTime) {
      attrTime = new Date().toISOString();
    } else {
      attrTime = attrTime.trim().replace(' ', 'T');
    }

    const attrTz = this.getAttribute('data-timezone') || this.getAttribute('timezone');
    const targetTz = attrTz || Intl.DateTimeFormat().resolvedOptions().timeZone;

    const hasOffset = /(Z|[+-]\d{2}:?\d{2})$/i.test(attrTime);

    let tzData, diffMs, isPast, sampleDateForMonthNames;

    if (hasOffset) {
      const rawDate = new Date(attrTime);
      if (isNaN(rawDate.getTime())) return;
      tzData = this._getWallClockDate(rawDate, targetTz);
      sampleDateForMonthNames = rawDate;
      const now = new Date();
      isPast = rawDate < now;
      diffMs = Math.abs(rawDate - now);
    } else {
      const match = attrTime.match(/^(\d{4})-(\d{2})-(\d{2})[T\s](\d{2}):(\d{2})(?::(\d{2}))?/);
      if (!match) {
        const rawDate = new Date(attrTime);
        if (isNaN(rawDate.getTime())) return;
        tzData = this._getWallClockDate(rawDate, targetTz);
        sampleDateForMonthNames = rawDate;
        const now = new Date();
        isPast = rawDate < now;
        diffMs = Math.abs(rawDate - now);
      } else {
        const tzYear = parseInt(match[1], 10);
        const tzMonth = parseInt(match[2], 10) - 1;
        const tzDay = parseInt(match[3], 10);
        const hr24 = parseInt(match[4], 10);
        const min = parseInt(match[5], 10);
        const sec = match[6] ? parseInt(match[6], 10) : 0;

        const activeTz = this._validateTz(targetTz);
        const wallClockAsUtc = new Date(Date.UTC(tzYear, tzMonth, tzDay, hr24, min, sec));

        const parts24 = new Intl.DateTimeFormat('en-US', {
          timeZone: 'UTC', hourCycle: 'h23',
          year: 'numeric', month: '2-digit', day: '2-digit',
          hour: '2-digit', minute: '2-digit', second: '2-digit',
          weekday: 'long'
        }).formatToParts(wallClockAsUtc);

        let map24 = {};
        parts24.forEach(p => map24[p.type] = p.value);

        tzData = {
          activeTz,
          map24,
          tzYear,
          tzMonth,
          tzDay,
          hr24,
          min,
          sec,
          wallClockAsUtc
        };

        sampleDateForMonthNames = wallClockAsUtc;

        const now = new Date();
        const nowTzData = this._getWallClockDate(now, activeTz);
        isPast = wallClockAsUtc < nowTzData.wallClockAsUtc;
        diffMs = Math.abs(wallClockAsUtc - nowTzData.wallClockAsUtc);
      }
    }

    const wallClockDate = new Date(tzData.tzYear, tzData.tzMonth, tzData.tzDay);
    let hr12 = tzData.hr24 % 12;
    if (hr12 === 0) hr12 = 12;
    const ampm = tzData.hr24 >= 12 ? 'PM' : 'AM';

    let W = wallClockDate.getDay();
    if (W === 0) W = 7;

    const monthTz = hasOffset ? tzData.activeTz : 'UTC';
    const fullMonth = new Intl.DateTimeFormat('en-US', { timeZone: monthTz, month: 'long' }).format(sampleDateForMonthNames);
    const shortMonth = new Intl.DateTimeFormat('en-US', { timeZone: monthTz, month: 'short' }).format(sampleDateForMonthNames);

    const tokens = {
      '%d': String(tzData.tzDay).padStart(2, '0'),
      '%D': tzData.map24.weekday,
      '%w': TimeZoneElement.getWeekNumber(wallClockDate),
      '%W': W,
      '%j': TimeZoneElement.getDayOfYear(wallClockDate),
      '%y': String(tzData.tzYear).slice(-2),
      '%Y': tzData.tzYear,
      '%m': String(tzData.tzMonth + 1).padStart(2, '0'),
      '%M': fullMonth,
      '%MM': shortMonth,
      '%H': String(tzData.hr24).padStart(2, '0'),
      '%h': hr12,
      '%i': ampm,
      '%e': String(tzData.min).padStart(2, '0'),
      '%s': String(tzData.sec).padStart(2, '0'),
      '%I': isPast ? 'ago' : ''
    };

    const totalSeconds = Math.floor(diffMs / 1000);
    const totalMinutes = Math.floor(totalSeconds / 60);
    const totalHours = Math.floor(totalMinutes / 60);
    const totalDays = Math.floor(totalHours / 24);

    tokens['$Y'] = Math.floor(totalDays / 365.2425);
    tokens['$m'] = Math.floor(totalDays / 30.4368);
    tokens['$d'] = totalDays;
    tokens['$H'] = totalHours;
    tokens['$e'] = totalMinutes;
    tokens['$s'] = totalSeconds;

    let output = this._rawTemplate || '';

    output = output.replace(/\[([^\]]+)\]/g, (match, innerGroup) => {
      let remSeconds = totalSeconds;

      const hasY = innerGroup.includes('$Y');
      const hasM = innerGroup.includes('$m');
      const hasD = innerGroup.includes('$d');
      const hasH = innerGroup.includes('$H');
      const hasE = innerGroup.includes('$e');
      const hasS = innerGroup.includes('$s');

      const SEC_YEAR = Math.floor(365.2425 * 86400);
      const SEC_MONTH = Math.floor(30.4368 * 86400);
      const SEC_DAY = 86400;
      const SEC_HOUR = 3600;
      const SEC_MIN = 60;

      let bY = 0, bM = 0, bD = 0, bH = 0, bE = 0, bS = 0;

      if (hasY) { bY = Math.floor(remSeconds / SEC_YEAR); remSeconds %= SEC_YEAR; }
      if (hasM) { bM = Math.floor(remSeconds / SEC_MONTH); remSeconds %= SEC_MONTH; }
      if (hasD) { bD = Math.floor(remSeconds / SEC_DAY); remSeconds %= SEC_DAY; }
      if (hasH) { bH = Math.floor(remSeconds / SEC_HOUR); remSeconds %= SEC_HOUR; }
      if (hasE) { bE = Math.floor(remSeconds / SEC_MIN); remSeconds %= SEC_MIN; }
      if (hasS) { bS = remSeconds; }

      const groupTokens = {
        '$Y': bY, '$m': bM, '$d': bD,
        '$H': bH, '$e': bE, '$s': bS
      };

      const segments = innerGroup.split(/\s+and\s+|\s*,\s*/i);
      const activeSegments = segments.filter(seg => {
        for (const key in groupTokens) {
          if (seg.includes(key) && groupTokens[key] === 0) {
            return false;
          }
        }
        return true;
      });

      let evaluated = activeSegments.join(' and ');

      const subKeys = Object.keys(groupTokens).sort((a, b) => b.length - a.length);

      subKeys.forEach(k => {
        const starRegex = new RegExp(`\\${k}\\*`, 'g');
        evaluated = evaluated.replace(starRegex, TimeZoneElement.getOrdinal(groupTokens[k]));
      });

      subKeys.forEach(k => {
        const regex = new RegExp(`\\${k}`, 'g');
        evaluated = evaluated.replace(regex, groupTokens[k]);
      });

      return evaluated;
    });

    const tokenKeys = Object.keys(tokens).sort((a, b) => b.length - a.length);

    tokenKeys.forEach(k => {
      const starRegex = new RegExp(`\\${k}\\*`, 'g');
      output = output.replace(starRegex, TimeZoneElement.getOrdinal(tokens[k]));
    });

    tokenKeys.forEach(k => {
      const regex = new RegExp(`\\${k}`, 'g');
      output = output.replace(regex, tokens[k]);
    });

    output = output.replace(/(-?\d+)\s+([A-Za-z]+)\^/g, (match, numStr, word) => {
      const count = Math.abs(parseInt(numStr, 10));
      if (count === 1) {
        return `${numStr} ${word}`;
      } else {
        if (word.endsWith('y') && !/[aeiou]y$/i.test(word)) {
          return `${numStr} ${word.slice(0, -1)}ies`;
        }
        return `${numStr} ${word}s`;
      }
    });

    this.innerHTML = output.trim();
  }
}

if (!customElements.get('time-zone')) {
  customElements.define('time-zone', TimeZoneElement);
}