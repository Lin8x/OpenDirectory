//! Five-field cron expressions (`minute hour day-of-month month day-of-week`)
//! for backup schedules. Supports `*`, lists (`1,15`), ranges (`1-5`), steps
//! (`*/15`, `0-30/10`) and day/month names (`mon`, `jan`). As in Vixie cron,
//! when both day fields are restricted a day matches if either does.

use chrono::{DateTime, Datelike, Duration, Local, TimeZone, Timelike};

#[derive(Debug, Clone)]
pub struct Cron {
    minute: u64,
    hour: u32,
    dom: u32,
    month: u16,
    dow: u8,
    dom_any: bool,
    dow_any: bool,
}

fn field(spec: &str, min: u32, max: u32, names: &[&str]) -> Result<(u64, bool), String> {
    let mut bits = 0u64;
    let any = spec == "*" || spec == "?";
    for part in spec.split(',') {
        let (range, step) = match part.split_once('/') {
            Some((r, s)) => (r, s.parse::<u32>().map_err(|_| format!("bad step in {part:?}"))?),
            None => (part, 1),
        };
        if step == 0 {
            return Err(format!("step can't be 0 in {part:?}"));
        }
        let val = |v: &str| -> Result<u32, String> {
            if let Some(i) = names.iter().position(|n| n.eq_ignore_ascii_case(v)) {
                return Ok(i as u32 + min);
            }
            v.parse::<u32>().map_err(|_| format!("{v:?} isn't a number"))
        };
        let (lo, hi) = if range == "*" || range == "?" {
            (min, max)
        } else if let Some((a, b)) = range.split_once('-') {
            (val(a)?, val(b)?)
        } else {
            let v = val(range)?;
            (v, if part.contains('/') { max } else { v })
        };
        if lo < min || hi > max || lo > hi {
            return Err(format!("{part:?} is outside {min}-{max}"));
        }
        let mut v = lo;
        while v <= hi {
            bits |= 1 << v;
            v += step;
        }
    }
    Ok((bits, any))
}

impl Cron {
    pub fn parse(s: &str) -> Result<Cron, String> {
        let f: Vec<&str> = s.split_whitespace().collect();
        if f.len() != 5 {
            return Err("use five fields: minute hour day-of-month month day-of-week (for example 0 2 * * *)".into());
        }
        const MONTHS: &[&str] = &["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
        const DAYS: &[&str] = &["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
        let (minute, _) = field(f[0], 0, 59, &[])?;
        let (hour, _) = field(f[1], 0, 23, &[])?;
        let (dom, dom_any) = field(f[2], 1, 31, &[])?;
        let (month, _) = field(f[3], 1, 12, MONTHS)?;
        // Day of week: 0-7, where both 0 and 7 are Sunday.
        let (mut dow, dow_any) = field(f[4], 0, 7, DAYS)?;
        if dow & (1 << 7) != 0 {
            dow = (dow | 1) & 0x7f;
        }
        Ok(Cron { minute, hour: hour as u32, dom: dom as u32, month: month as u16, dow: dow as u8, dom_any, dow_any })
    }

    fn day_matches(&self, t: &DateTime<Local>) -> bool {
        let dom = self.dom & (1 << t.day()) != 0;
        let dow = self.dow & (1 << t.weekday().num_days_from_sunday()) != 0;
        match (self.dom_any, self.dow_any) {
            (true, true) => true,
            (true, false) => dow,
            (false, true) => dom,
            (false, false) => dom || dow,
        }
    }

    /// The first matching minute after `after`, within the next 366 days.
    pub fn next_after(&self, after: DateTime<Local>) -> Option<DateTime<Local>> {
        let start = after.with_second(0)?.with_nanosecond(0)? + Duration::minutes(1);
        let mut t = start;
        let limit = start + Duration::days(366);
        while t < limit {
            if self.month & (1 << t.month()) == 0 || !self.day_matches(&t) {
                // Jump to the next day's midnight.
                let next = (t.date_naive() + Duration::days(1)).and_hms_opt(0, 0, 0)?;
                t = Local.from_local_datetime(&next).earliest().unwrap_or(t + Duration::hours(1));
                continue;
            }
            if self.hour & (1 << t.hour()) == 0 {
                t = t.with_minute(0)? + Duration::hours(1);
                continue;
            }
            if self.minute & (1 << t.minute()) != 0 {
                return Some(t);
            }
            t += Duration::minutes(1);
        }
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(y: i32, mo: u32, d: u32, h: u32, mi: u32) -> DateTime<Local> {
        Local.with_ymd_and_hms(y, mo, d, h, mi, 0).unwrap()
    }

    #[test]
    fn parses_and_steps() {
        let c = Cron::parse("*/15 2 * * *").unwrap();
        assert_eq!(c.next_after(at(2026, 11, 25, 1, 50)), Some(at(2026, 11, 25, 2, 0)));
        assert_eq!(c.next_after(at(2026, 11, 25, 2, 0)), Some(at(2026, 11, 25, 2, 15)));
        assert_eq!(c.next_after(at(2026, 11, 25, 2, 45)), Some(at(2026, 11, 26, 2, 0)));
    }

    #[test]
    fn weekdays_months_and_names() {
        // 2026-11-28 is a Saturday.
        let c = Cron::parse("30 9 * * mon-fri").unwrap();
        assert_eq!(c.next_after(at(2026, 11, 28, 0, 0)), Some(at(2026, 11, 30, 9, 30)));
        let c = Cron::parse("0 0 1 jan,jul *").unwrap();
        assert_eq!(c.next_after(at(2026, 11, 28, 0, 0)), Some(at(2027, 1, 1, 0, 0)));
        let c = Cron::parse("0 3 * * 7").unwrap();
        assert_eq!(c.next_after(at(2026, 11, 28, 0, 0)), Some(at(2026, 11, 29, 3, 0)));
    }

    #[test]
    fn rejects_bad_input() {
        assert!(Cron::parse("* * *").is_err());
        assert!(Cron::parse("60 * * * *").is_err());
        assert!(Cron::parse("*/0 * * * *").is_err());
        assert!(Cron::parse("x * * * *").is_err());
    }
}
