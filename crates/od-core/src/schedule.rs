//! When backups run: shared by server backups and device backups, which run
//! on the device's own clock.

use chrono::{DateTime, Datelike, Duration, Local, NaiveTime, TimeZone, Utc};
use serde::{Deserialize, Serialize};

use crate::cron;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Frequency {
    Manual,
    Hourly,
    Daily,
    Weekly,
    /// Day `day_of_month` of every month, at `time` (31 means the last day).
    Monthly,
    /// Every `every` `unit`s (minutes, hours, days, weeks or months),
    /// counted from the last run.
    Every,
    /// A five-field cron expression in `cron` (local time).
    Cron,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum Unit {
    Minutes,
    #[default]
    Hours,
    Days,
    Weeks,
    Months,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Schedule {
    pub frequency: Frequency,
    /// "HH:MM" on the clock of whatever runs the backup (the server, or the
    /// device for device backups), for daily, weekly and monthly.
    #[serde(default = "two_am")]
    pub time: String,
    /// 0 = Monday … 6 = Sunday, for weekly.
    #[serde(default)]
    pub weekday: u32,
    /// 1-31, for monthly (31 = the last day of the month).
    #[serde(default = "one")]
    pub day_of_month: u32,
    /// For "every": how many units between runs.
    #[serde(default = "one")]
    pub every: u32,
    #[serde(default)]
    pub unit: Unit,
    /// For "cron": minute hour day-of-month month day-of-week.
    #[serde(default)]
    pub cron: String,
}
fn one() -> u32 {
    1
}
fn two_am() -> String {
    "02:00".into()
}

impl Schedule {
    pub fn next_after(&self, after: DateTime<Utc>) -> Option<DateTime<Utc>> {
        let t = NaiveTime::parse_from_str(&self.time, "%H:%M").unwrap_or(NaiveTime::from_hms_opt(2, 0, 0).expect("valid"));
        let local = after.with_timezone(&Local);
        match self.frequency {
            Frequency::Manual => None,
            Frequency::Hourly => Some(after + Duration::hours(1)),
            Frequency::Every => {
                let n = self.every.max(1) as i64;
                Some(match self.unit {
                    Unit::Minutes => after + Duration::minutes(n.max(5)),
                    Unit::Hours => after + Duration::hours(n),
                    Unit::Days => after + Duration::days(n),
                    Unit::Weeks => after + Duration::weeks(n),
                    Unit::Months => after.checked_add_months(chrono::Months::new(n as u32)).unwrap_or(after + Duration::days(30 * n)),
                })
            }
            Frequency::Cron => cron::Cron::parse(&self.cron).ok().and_then(|c| c.next_after(local)).map(|t| t.with_timezone(&Utc)),
            Frequency::Monthly => {
                let mut month = local.date_naive().with_day(1)?;
                for _ in 0..14 {
                    let last = (month + chrono::Months::new(1) - Duration::days(1)).day();
                    let day = month.with_day(self.day_of_month.clamp(1, 31).min(last))?;
                    if let Some(at) = Local.from_local_datetime(&day.and_time(t)).earliest() {
                        let at = at.with_timezone(&Utc);
                        if at > after {
                            return Some(at);
                        }
                    }
                    month = month + chrono::Months::new(1);
                }
                None
            }
            Frequency::Daily | Frequency::Weekly => {
                for d in 0..9 {
                    let day = local.date_naive() + Duration::days(d);
                    if self.frequency == Frequency::Weekly && day.weekday().num_days_from_monday() != self.weekday % 7 {
                        continue;
                    }
                    if let Some(at) = Local.from_local_datetime(&day.and_time(t)).earliest() {
                        let at = at.with_timezone(&Utc);
                        if at > after {
                            return Some(at);
                        }
                    }
                }
                None
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sch(frequency: Frequency, time: &str, weekday: u32) -> Schedule {
        Schedule { frequency, time: time.into(), weekday, day_of_month: 1, every: 1, unit: Unit::Hours, cron: String::new() }
    }

    #[test]
    fn schedule_every_monthly_and_cron() {
        use chrono::Timelike;
        let base = Utc.with_ymd_and_hms(2026, 11, 25, 12, 0, 0).unwrap();
        let mut e = sch(Frequency::Every, "02:00", 0);
        e.every = 30;
        e.unit = Unit::Minutes;
        assert_eq!(e.next_after(base), Some(base + Duration::minutes(30)));
        e.every = 2;
        e.unit = Unit::Months;
        assert_eq!(e.next_after(base), Some(Utc.with_ymd_and_hms(2027, 1, 25, 12, 0, 0).unwrap()));
        let mut m = sch(Frequency::Monthly, "03:30", 0);
        m.day_of_month = 31;
        let n = m.next_after(base).unwrap().with_timezone(&Local);
        assert_eq!((n.month(), n.day()), (11, 30), "31 means the last day of the month");
        let mut c = sch(Frequency::Cron, "02:00", 0);
        c.cron = "15 */6 * * 1-5".into();
        let n = c.next_after(base).unwrap().with_timezone(&Local);
        assert_eq!(n.minute(), 15);
        assert_eq!(n.hour() % 6, 0);
        assert!(n.weekday().num_days_from_monday() < 5);
    }

    #[test]
    fn schedule_next() {
        let base = Utc.with_ymd_and_hms(2026, 11, 25, 12, 0, 0).unwrap();
        let s = sch(Frequency::Hourly, "02:00", 0);
        assert_eq!(s.next_after(base), Some(base + Duration::hours(1)));
        let d = sch(Frequency::Daily, "02:00", 0);
        let n = d.next_after(base).unwrap();
        assert!(n > base && n - base <= Duration::hours(24));
        let w = sch(Frequency::Weekly, "02:00", 6);
        let n = w.next_after(base).unwrap();
        assert_eq!(n.with_timezone(&Local).weekday().num_days_from_monday(), 6);
        assert!(sch(Frequency::Manual, "02:00", 0).next_after(base).is_none());
    }
}
