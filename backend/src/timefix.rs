//! time64 shim for the old 4.4 MIPS kernel.
//! musl declares a 32-bit timespec here; Rust std expects time64 on newer musl.
//! We talk to the legacy kernel syscall and write the layout libc actually uses.
use std::os::raw::{c_int, c_long};

#[repr(C)]
struct Ts32 { tv_sec: i32, tv_nsec: i32 }

unsafe fn real_clock_gettime(clk: c_int, tp: *mut u8) -> c_int {
    if tp.is_null() { return -1; }
    let mut t = Ts32 { tv_sec: 0, tv_nsec: 0 };
    let r = libc::syscall(libc::SYS_clock_gettime, clk as c_long, &mut t as *mut Ts32);
    if r == 0 {
        let size = std::mem::size_of::<libc::timespec>();
        let off = std::mem::offset_of!(libc::timespec, tv_nsec);
        std::ptr::write_bytes(tp, 0, size);
        if size <= 8 {
            *(tp as *mut i32) = t.tv_sec;
            *(tp.add(off) as *mut i32) = t.tv_nsec;
        } else {
            *(tp as *mut i64) = t.tv_sec as i64;
            *(tp.add(off) as *mut i32) = t.tv_nsec;
        }
        0
    } else {
        -1
    }
}

#[no_mangle]
pub unsafe extern "C" fn clock_gettime(clk: c_int, tp: *mut u8) -> c_int { real_clock_gettime(clk, tp) }

#[no_mangle]
pub unsafe extern "C" fn __clock_gettime64(clk: c_int, tp: *mut u8) -> c_int { real_clock_gettime(clk, tp) }
