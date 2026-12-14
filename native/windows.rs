// Geometry is in Electron display-independent pixels. Origins can be negative.
#[no_mangle]
pub extern "C" fn extent(value: f64, minimum: f64, available: f64) -> f64 {
    (value + 0.5).floor().min(available).max(minimum)
}

#[no_mangle]
pub extern "C" fn origin(value: f64, start: f64, space: f64, size: f64) -> f64 {
    (value + 0.5).floor().min(start + space - size).max(start)
}

// Return translation and scale for a compositor-only transition.
static mut TRANSFORM: [f64; 4] = [0.0; 4];
#[no_mangle]
pub extern "C" fn transform(x:f64,y:f64,w:f64,h:f64,tx:f64,ty:f64,tw:f64,th:f64) -> *const f64 {
    // Each synchronous call is consumed immediately in the main thread.
    unsafe { TRANSFORM = [x-tx, y-ty, w/tw, h/th]; }
    core::ptr::addr_of!(TRANSFORM).cast()
}
