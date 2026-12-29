//! Installing the apps that a backup lists.

use od_core::manage::{PackageOp, SoftwareReport};

pub async fn install(list: SoftwareReport, test: bool) -> String {
    let have = match crate::manage::software::list().await {
        Ok(h) => h,
        Err(e) => return format!("Apps weren't installed: {e:#}"),
    };
    let has = |id: &str| have.items.iter().any(|h| h.package_id.eq_ignore_ascii_case(id));
    let (can, cannot): (Vec<_>, Vec<_>) = list
        .items
        .iter()
        .filter(|a| a.package_id.is_empty() || !has(&a.package_id))
        .partition(|a| !a.package_id.is_empty() && have.managers.contains(&a.manager));
    // Without a package manager there is nowhere to get them from.
    let by_hand: Vec<&str> = cannot.iter().filter(|a| !have.items.iter().any(|h| h.name == a.name)).map(|a| a.name.as_str()).collect();
    let mut t = vec![];
    if test {
        t.push(format!("Apps: {} would be installed.", can.len()));
    } else {
        let (mut ok, mut failed) = (0, vec![]);
        for a in can {
            match crate::manage::software::package(PackageOp::Install, &a.package_id, &a.manager).await {
                Ok(_) => ok += 1,
                Err(e) => failed.push(format!("{} ({e:#})", a.name)),
            }
        }
        t.push(format!("Apps: {ok} installed."));
        if !failed.is_empty() {
            t.push(format!("Failed: {}.", failed.join(", ")));
        }
    }
    if !by_hand.is_empty() {
        let more = if by_hand.len() > 20 { format!(" and {} more", by_hand.len() - 20) } else { String::new() };
        t.push(format!("Install by hand: {}{more}.", by_hand[..by_hand.len().min(20)].join(", ")));
    }
    t.join(" ")
}
