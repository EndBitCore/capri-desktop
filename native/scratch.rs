const SIZE: usize = 8192;
static mut BUFFER: [f32; SIZE] = [0.0; SIZE];

#[no_mangle]
pub extern "C" fn samples() -> *mut f32 {
    core::ptr::addr_of_mut!(BUFFER).cast()
}

// Each player owns a single-threaded WebAssembly instance.
#[no_mangle]
pub extern "C" fn scratch(backwards: bool, drive: f32) {
    let audio = unsafe { core::slice::from_raw_parts_mut(samples(), SIZE) };
    if backwards {
        audio.reverse();
    }
    for value in audio {
        let x = *value * drive;
        *value = x / (1.0 + x.abs());
    }
}

// Layout: 36 smoothed bars followed by 36 peak markers.
static mut BARS: [f32; 72] = [0.0; 72];

#[no_mangle]
pub extern "C" fn spectrum(length: usize) -> *const f32 {
    let audio = unsafe { core::slice::from_raw_parts(samples(), length.min(SIZE)) };
    let bars = unsafe { core::slice::from_raw_parts_mut(core::ptr::addr_of_mut!(BARS).cast::<f32>(), 72) };
    let step = (audio.len() / 36).max(1);
    for i in 0..36 {
        let start = (i * step).min(audio.len());
        let end = (start + step).min(audio.len());
        let energy: f32 = audio[start..end].iter().map(|x| x * x).sum();
        let target = ((energy / step as f32).sqrt() * 4.0).min(1.0);
        bars[i] += (target - bars[i]) * 0.35;
        bars[i + 36] = bars[i].max(bars[i + 36] - 0.012);
    }
    bars.as_ptr()
}

// Angular speed is measured in degrees per second, elapsed time in seconds.
#[no_mangle]
pub extern "C" fn platter_velocity(current: f64, target: f64, seconds: f64, grip: f64) -> f64 {
    target + (current - target) * (-grip * seconds).exp()
}

#[no_mangle]
pub extern "C" fn platter_rate(velocity: f64, motor: f64) -> f64 {
    (velocity / motor.max(1.0)).clamp(-4.0, 4.0)
}

// Energy envelope at 100 Hz, ordered from oldest to newest.
// Correlate positive onsets to avoid counting sustained notes as beats.
#[no_mangle]
pub extern "C" fn tempo(length: usize) -> f64 {
    if !(400..=1200).contains(&length) { return 0.0; }
    let audio = unsafe { core::slice::from_raw_parts_mut(samples(), length) };
    for i in (1..length).rev() {
        audio[i] = (audio[i] - audio[i-1]).max(0.0);
    }
    audio[0] = 0.0;
    let mut best = 0.0;
    let mut period = 0;
    for lag in 32..=92 {
        let (mut cross, mut left, mut right) = (0.0, 0.0, 0.0);
        for i in lag..length {
            let a = audio[i];
            let b = audio[i-lag];
            cross += a*b;
            left += a*a;
            right += b*b;
        }
        let score = cross / (left*right).sqrt().max(1e-8);
        if score > best + 0.015 {
            best = score;
            period = lag;
        }
    }
    if best < 0.24 { return 0.0; }
    6000.0 / period as f64
}
