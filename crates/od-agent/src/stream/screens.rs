//! The endpoint's screens, and which part of the desktop a session shows.
//!
//! A viewer can show every screen as one picture or one screen at a time,
//! and switch while connected. Pointer positions from the viewer are 0..1
//! across the picture; [`Mapping`] turns them into 0..1 across the whole
//! desktop, which is what the input injectors expect.

use od_core::protocol::ScreenInfo;

/// A rectangle in desktop pixels.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Rect {
    pub x: i32,
    pub y: i32,
    pub w: u32,
    pub h: u32,
}

impl Rect {
    /// Encoders want even sizes (4:2:0 chroma); drop a column or row if needed.
    pub fn even(self) -> Rect {
        Rect { w: (self.w & !1).max(2), h: (self.h & !1).max(2), ..self }
    }
}

/// The screens and the desktop that holds them all.
#[derive(Debug, Clone, Default)]
pub struct Layout {
    pub screens: Vec<ScreenInfo>,
    pub desktop: Option<Rect>,
}

impl Layout {
    pub fn screen(&self, i: i32) -> Option<Rect> {
        self.screens.iter().find(|s| s.index == i).map(|s| Rect { x: s.x, y: s.y, w: s.width, h: s.height })
    }
    pub fn primary(&self) -> Option<&ScreenInfo> {
        self.screens.iter().find(|s| s.primary).or(self.screens.first())
    }
}

/// From the viewer's picture to the whole desktop.
#[derive(Debug, Clone, Copy, Default)]
pub struct Mapping {
    /// The part of the desktop in the picture.
    pub region: Option<Rect>,
    pub desktop: Option<Rect>,
}

impl Mapping {
    pub fn map(&self, x: f64, y: f64) -> (f64, f64) {
        let (x, y) = (x.clamp(0.0, 1.0), y.clamp(0.0, 1.0));
        match (self.region, self.desktop) {
            (Some(r), Some(d)) if d.w > 1 && d.h > 1 => {
                let px = (r.x - d.x) as f64 + x * (r.w.saturating_sub(1)) as f64;
                let py = (r.y - d.y) as f64 + y * (r.h.saturating_sub(1)) as f64;
                ((px / (d.w - 1) as f64).clamp(0.0, 1.0), (py / (d.h - 1) as f64).clamp(0.0, 1.0))
            }
            _ => (x, y),
        }
    }
}

/// Screens left to right, then top to bottom, numbered from 0.
#[cfg_attr(not(any(windows, target_os = "linux")), allow(dead_code))]
pub fn order(mut v: Vec<ScreenInfo>) -> Vec<ScreenInfo> {
    v.sort_by_key(|s| (s.x, s.y));
    for (i, s) in v.iter_mut().enumerate() {
        s.index = i as i32;
    }
    v
}

/// The bounding box of all screens.
#[cfg_attr(not(windows), allow(dead_code))]
pub fn bounds(v: &[ScreenInfo]) -> Option<Rect> {
    let x0 = v.iter().map(|s| s.x).min()?;
    let y0 = v.iter().map(|s| s.y).min()?;
    let x1 = v.iter().map(|s| s.x + s.width as i32).max()?;
    let y1 = v.iter().map(|s| s.y + s.height as i32).max()?;
    Some(Rect { x: x0, y: y0, w: (x1 - x0) as u32, h: (y1 - y0) as u32 })
}

// ------------------------------------------------------------ X11 (RandR)

/// The monitors of an X display, from RandR. The desktop is the root
/// window, which x11grab captures as "all screens".
#[cfg(target_os = "linux")]
pub fn x11(display: &str) -> Layout {
    use x11_dl::{xlib, xrandr};
    let (Ok(x), Ok(rr)) = (xlib::Xlib::open(), xrandr::Xrandr::open()) else {
        return Layout::default();
    };
    let Ok(name) = std::ffi::CString::new(display) else { return Layout::default() };
    unsafe {
        let dpy = (x.XOpenDisplay)(name.as_ptr());
        if dpy.is_null() {
            let shown = display.to_string();
            tracing::warn!("screens: can't open X display {shown}");
            return Layout::default();
        }
        let screen = (x.XDefaultScreen)(dpy);
        let root = (x.XRootWindow)(dpy, screen);
        let desktop = Rect { x: 0, y: 0, w: (x.XDisplayWidth)(dpy, screen) as u32, h: (x.XDisplayHeight)(dpy, screen) as u32 };
        let mut n = 0;
        let mons = (rr.XRRGetMonitors)(dpy, root, 1, &mut n);
        let mut v = vec![];
        if !mons.is_null() {
            for m in std::slice::from_raw_parts(mons, n.max(0) as usize) {
                let label = if m.name == 0 {
                    String::new()
                } else {
                    let p = (x.XGetAtomName)(dpy, m.name);
                    if p.is_null() {
                        String::new()
                    } else {
                        let s = std::ffi::CStr::from_ptr(p).to_string_lossy().to_string();
                        (x.XFree)(p as *mut _);
                        s
                    }
                };
                if m.width > 0 && m.height > 0 {
                    v.push(ScreenInfo {
                        index: 0,
                        name: label,
                        x: m.x,
                        y: m.y,
                        width: m.width as u32,
                        height: m.height as u32,
                        primary: m.primary != 0,
                    });
                }
            }
            (rr.XRRFreeMonitors)(mons);
        }
        (x.XCloseDisplay)(dpy);
        Layout { screens: order(v), desktop: Some(desktop) }
    }
}

// ------------------------------------------------------------ Windows

/// The monitors of the interactive desktop and the virtual screen that
/// holds them. Call [`windows_dpi_aware`] first so sizes are real pixels.
#[cfg(windows)]
pub fn windows() -> Layout {
    use windows_sys::Win32::Foundation::{BOOL, LPARAM, RECT};
    use windows_sys::Win32::Graphics::Gdi::{EnumDisplayMonitors, GetMonitorInfoW, HDC, HMONITOR, MONITORINFOEXW};
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        GetSystemMetrics, SM_CXVIRTUALSCREEN, SM_CYVIRTUALSCREEN, SM_XVIRTUALSCREEN, SM_YVIRTUALSCREEN,
    };
    unsafe extern "system" fn each(m: HMONITOR, _: HDC, _: *mut RECT, data: LPARAM) -> BOOL {
        let v = &mut *(data as *mut Vec<ScreenInfo>);
        let mut info: MONITORINFOEXW = std::mem::zeroed();
        info.monitorInfo.cbSize = std::mem::size_of::<MONITORINFOEXW>() as u32;
        if GetMonitorInfoW(m, &mut info as *mut MONITORINFOEXW as *mut _) != 0 {
            let r = info.monitorInfo.rcMonitor;
            let end = info.szDevice.iter().position(|c| *c == 0).unwrap_or(info.szDevice.len());
            v.push(ScreenInfo {
                index: 0,
                name: String::from_utf16_lossy(&info.szDevice[..end]),
                x: r.left,
                y: r.top,
                width: (r.right - r.left).max(0) as u32,
                height: (r.bottom - r.top).max(0) as u32,
                primary: info.monitorInfo.dwFlags & 1 != 0, // MONITORINFOF_PRIMARY
            });
        }
        1
    }
    let mut v: Vec<ScreenInfo> = vec![];
    unsafe {
        EnumDisplayMonitors(0, std::ptr::null(), Some(each), &mut v as *mut Vec<ScreenInfo> as LPARAM);
        let desktop = Rect {
            x: GetSystemMetrics(SM_XVIRTUALSCREEN),
            y: GetSystemMetrics(SM_YVIRTUALSCREEN),
            w: GetSystemMetrics(SM_CXVIRTUALSCREEN).max(0) as u32,
            h: GetSystemMetrics(SM_CYVIRTUALSCREEN).max(0) as u32,
        };
        Layout { desktop: (desktop.w > 0).then_some(desktop).or_else(|| bounds(&v)), screens: order(v) }
    }
}

/// Real pixel sizes and positions on scaled (high-DPI) screens.
#[cfg(windows)]
pub fn windows_dpi_aware() {
    unsafe {
        windows_sys::Win32::UI::WindowsAndMessaging::SetProcessDPIAware();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn s(x: i32, y: i32, w: u32, h: u32, primary: bool) -> ScreenInfo {
        ScreenInfo { index: 9, name: String::new(), x, y, width: w, height: h, primary }
    }

    #[test]
    fn screens_are_numbered_left_to_right() {
        let v = order(vec![s(1920, 0, 1920, 1080, true), s(0, 0, 1920, 1080, false)]);
        assert_eq!((v[0].x, v[0].index), (0, 0));
        assert_eq!((v[1].x, v[1].index, v[1].primary), (1920, 1, true));
        assert_eq!(bounds(&v), Some(Rect { x: 0, y: 0, w: 3840, h: 1080 }));
        let l = Layout { screens: v, desktop: None };
        assert_eq!(l.primary().unwrap().index, 1);
        assert_eq!(l.screen(1), Some(Rect { x: 1920, y: 0, w: 1920, h: 1080 }));
    }

    #[test]
    fn pointer_maps_from_one_screen_to_the_desktop() {
        let d = Rect { x: 0, y: 0, w: 3840, h: 1080 };
        let m = Mapping { region: Some(Rect { x: 1920, y: 0, w: 1920, h: 1080 }), desktop: Some(d) };
        let (x, y) = m.map(0.0, 0.0);
        assert!((x * 3839.0 - 1920.0).abs() < 0.01 && y == 0.0);
        let (x, _) = m.map(1.0, 1.0);
        assert!((x - 1.0).abs() < 1e-9);
        // Windows' virtual screen can start left of the main screen.
        let d = Rect { x: -1920, y: 0, w: 3840, h: 1080 };
        let m = Mapping { region: Some(Rect { x: 0, y: 0, w: 1920, h: 1080 }), desktop: Some(d) };
        assert!((m.map(0.0, 0.5).0 * 3839.0 - 1920.0).abs() < 0.01);
        // No layout: unchanged.
        assert_eq!(Mapping::default().map(0.25, 0.75), (0.25, 0.75));
        assert_eq!(Rect { x: 0, y: 0, w: 1365, h: 767 }.even(), Rect { x: 0, y: 0, w: 1364, h: 766 });
    }
}
