//! A host on Windows that unloads the plugin once its window has been open, then loads it again, as a
//! DAW does between projects. wry leaves its window class registered with a procedure in the DLL, so
//! the next window called code that was gone, and the DAW crashed.
//!
//! Needs the built CHIMERA.clap, in CHIMERA_CLAP: windows/ci.sh runs it.
#![cfg(target_os = "windows")]

use std::ffi::{CStr, CString, OsStr, c_char, c_void};
use std::os::windows::ffi::OsStrExt;
use std::path::Path;
use std::ptr::{null, null_mut};
use std::time::{Duration, Instant};

use clap_sys::entry::clap_plugin_entry;
use clap_sys::ext::gui::{CLAP_EXT_GUI, CLAP_WINDOW_API_WIN32, clap_plugin_gui, clap_window, clap_window_handle};
use clap_sys::factory::plugin_factory::{CLAP_PLUGIN_FACTORY_ID, clap_plugin_factory};
use clap_sys::host::clap_host;
use clap_sys::version::CLAP_VERSION;
use windows_sys::Win32::Foundation::FreeLibrary;
use windows_sys::Win32::System::LibraryLoader::{GetProcAddress, LoadLibraryW};
use windows_sys::Win32::System::Memory::{MEM_RESERVE, PAGE_NOACCESS, VirtualAlloc};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DestroyWindow, DispatchMessageW, GW_CHILD, GetWindow, MSG, PM_REMOVE, PeekMessageW, TranslateMessage, WS_OVERLAPPEDWINDOW, WS_VISIBLE,
};

const ID: &CStr = c"com.github.jamesondh.chimera";

unsafe extern "C" fn no_extension(_: *const clap_host, _: *const c_char) -> *const c_void {
    null()
}
unsafe extern "C" fn ignore(_: *const clap_host) {}

fn wide(s: impl AsRef<OsStr>) -> Vec<u16> {
    s.as_ref().encode_wide().chain([0]).collect()
}

/// Load the plugin, open its window for a moment, close it and unload the plugin. Returns where it was loaded.
fn open_and_unload(path: &Path) -> *mut c_void {
    let host = clap_host {
        clap_version: CLAP_VERSION,
        host_data: null_mut(),
        name: c"test".as_ptr(),
        vendor: c"".as_ptr(),
        url: c"".as_ptr(),
        version: c"1".as_ptr(),
        get_extension: Some(no_extension),
        request_restart: Some(ignore),
        request_process: Some(ignore),
        request_callback: Some(ignore),
    };
    // SAFETY: CLAP's calls in the order a host makes them, all on this thread
    unsafe {
        let dll = LoadLibraryW(wide(path).as_ptr());
        assert!(!dll.is_null(), "couldn't load {}", path.display());
        let entry = &*(GetProcAddress(dll, c"clap_entry".as_ptr().cast()).expect("no clap_entry") as *const clap_plugin_entry);
        let name = CString::new(path.to_str().unwrap()).unwrap();
        assert!(entry.init.unwrap()(name.as_ptr()));
        let factory = entry.get_factory.unwrap()(CLAP_PLUGIN_FACTORY_ID.as_ptr()) as *const clap_plugin_factory;
        let plugin = (*factory).create_plugin.unwrap()(factory, &host, ID.as_ptr());
        assert!((*plugin).init.unwrap()(plugin));
        let gui = &*((*plugin).get_extension.unwrap()(plugin, CLAP_EXT_GUI.as_ptr()) as *const clap_plugin_gui);

        let window = CreateWindowExW(0, wide("STATIC").as_ptr(), null(), WS_OVERLAPPEDWINDOW | WS_VISIBLE, 0, 0, 900, 700, null_mut(), null_mut(), null_mut(), null());
        assert!(!window.is_null());
        assert!(gui.create.unwrap()(plugin, CLAP_WINDOW_API_WIN32.as_ptr(), false));
        let parent = clap_window { api: CLAP_WINDOW_API_WIN32.as_ptr(), specific: clap_window_handle { win32: window } };
        assert!(gui.set_parent.unwrap()(plugin, &parent));
        let opened = Instant::now();
        while opened.elapsed() < Duration::from_secs(2) {
            let mut message: MSG = std::mem::zeroed();
            while PeekMessageW(&mut message, null_mut(), 0, 0, PM_REMOVE) != 0 {
                TranslateMessage(&message);
                DispatchMessageW(&message);
            }
            std::thread::sleep(Duration::from_millis(5));
        }
        assert!(!GetWindow(window, GW_CHILD).is_null(), "the editor made no window");
        gui.destroy.unwrap()(plugin);
        DestroyWindow(window);

        (*plugin).destroy.unwrap()(plugin);
        entry.deinit.unwrap()();
        FreeLibrary(dll);
        dll
    }
}

#[test]
#[ignore = "needs the built plugin in CHIMERA_CLAP: windows/ci.sh runs it"]
fn the_window_opens_again_after_the_host_unloads_the_plugin() {
    let built = std::env::var_os("CHIMERA_CLAP").expect("CHIMERA_CLAP");
    let folder = std::env::temp_dir().join(format!("chimera-reload-{}", std::process::id()));
    std::fs::create_dir_all(&folder).unwrap();
    let (first, second) = (folder.join("first.clap"), folder.join("second.clap"));
    for copy in [&first, &second] {
        std::fs::copy(&built, copy).unwrap();
    }
    let at = open_and_unload(&first);
    // Loaded where the first was, the second would have the same code at the same address, which hides the
    // crash: take that address. (Taken already if the first is still loaded, as it should be.)
    // SAFETY: only reserves memory
    let taken = unsafe { VirtualAlloc(at, 4096, MEM_RESERVE, PAGE_NOACCESS) };
    println!("the plugin was unloaded: {}", !taken.is_null());
    open_and_unload(&second);
    // and the same file again, as a DAW does: still loaded, it starts again from where it was left
    open_and_unload(&first);
}
