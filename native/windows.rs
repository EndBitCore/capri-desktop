// Geometry is in Electron display-independent pixels. Origins can be negative.
// The watcher consumes the result synchronously, before projecting the next window.
static mut PROJECTION: [f64; 3] = [0.0; 3];
#[no_mangle]
pub extern "C" fn project(x: f64, y: f64, w: f64, h: f64,
                          left: f64, top: f64, width: f64, height: f64) -> *const f64 {
    let (x, y) = (x - left, y - top);
    let visible = x < width && x + w > 0.0 && y < height && y + h > 0.0;
    unsafe { PROJECTION = [x, y, visible as u8 as f64]; }
    core::ptr::addr_of!(PROJECTION).cast()
}

#[no_mangle]
pub extern "C" fn extent(value: f64, minimum: f64, available: f64) -> f64 {
    (value + 0.5).floor().min(available).max(minimum)
}

#[no_mangle]
pub extern "C" fn origin(value: f64, start: f64, space: f64, size: f64) -> f64 {
    (value + 0.5).floor().min(start + space - size).max(start)
}

// The overlay writes rectangles in front-to-back order. A single synchronous
// call fills the last column with a bit mask (1 = enter, 2 = exit).
const LIMIT: usize = 1024;
static mut WINDOWS: [[f64; 5]; LIMIT] = [[0.; 5]; LIMIT];

#[no_mangle]
pub extern "C" fn window_buffer() -> *mut f64 {
    core::ptr::addr_of_mut!(WINDOWS).cast()
}

#[no_mangle]
pub extern "C" fn window_limit() -> usize { LIMIT }

#[no_mangle]
pub extern "C" fn bolt_contacts(count: usize, ax: f64, ay: f64, bx: f64, by: f64) {
    let rows = unsafe { &mut *core::ptr::addr_of_mut!(WINDOWS) };
    let (dx, dy) = (bx - ax, by - ay);
    for i in 0..count.min(LIMIT) {
        let [x, y, w, h, _] = rows[i];
        rows[i][4] = 0.;
        let mut enter = f64::NEG_INFINITY;
        let mut exit = f64::INFINITY;
        for (offset, size, delta) in [(x - ax, w, dx), (y - ay, h, dy)] {
            if delta == 0. {
                if offset >= 0. || offset + size <= 0. {
                    exit = f64::NEG_INFINITY;
                    break;
                }
            } else {
                let p = offset / delta;
                let q = (offset + size) / delta;
                enter = enter.max(p.min(q));
                exit = exit.min(p.max(q));
            }
        }
        if exit <= enter { continue; }
        for (t, flag) in [(enter, 1.), (exit, 2.)] {
            if t <= 0. || t > 1. { continue; }
            let (px, py) = (ax + dx*t, ay + dy*t);
            let covered = rows[..i].iter().any(|&[l, top, width, height, _]| {
                px >= l && px <= l + width && py >= top && py <= top + height
            });
            if !covered { rows[i][4] += flag; }
        }
    }
}

// Return translation and scale for a compositor-only transition.
static mut TRANSFORM: [f64; 4] = [0.0; 4];
#[no_mangle]
pub extern "C" fn transform(x:f64,y:f64,w:f64,h:f64,tx:f64,ty:f64,tw:f64,th:f64) -> *const f64 {
    // Each synchronous call is consumed immediately in the main thread.
    unsafe { TRANSFORM = [x-tx, y-ty, w/tw, h/th]; }
    core::ptr::addr_of!(TRANSFORM).cast()
}
