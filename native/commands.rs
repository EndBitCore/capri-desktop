use std::cell::RefCell;
use std::collections::BTreeMap;

// Each Electron main process owns one index. IDs are 1-based positions in
// the JS route table. A zero result means no command should run.
#[derive(Default)]
struct Index {
    bytes: Vec<u8>,
    exact: BTreeMap<Vec<u8>, [u32; 3]>,
    queries: BTreeMap<Vec<u8>, [u32; 3]>,
}

thread_local! {
    static INDEX: RefCell<Index> = RefCell::new(Index::default());
}

#[no_mangle]
pub extern "C" fn buffer(len: usize) -> *mut u8 {
    INDEX.with_borrow_mut(|index| {
        index.bytes.resize(len, 0);
        index.bytes.as_mut_ptr()
    })
}

#[no_mangle]
pub extern "C" fn register(id: u32, channel: usize, query: bool) {
    INDEX.with_borrow_mut(|index| {
        let key = index.bytes.clone();
        let table = if query { &mut index.queries } else { &mut index.exact };
        let slot = &mut table.entry(key).or_default()[channel];
        if *slot == 0 { *slot = id; }
    })
}

// Exact phrases beat templates. Within each group prefer the requested
// channel or a shared command, then preserve the user's library order.
fn rank(ids: &[u32; 3], voice: bool) -> (bool, u32) {
    let own = voice as usize;
    [ids[own], ids[2]].into_iter().filter(|&id| id != 0).min()
        .map(|id| (false, id)).unwrap_or((true, ids[1-own]))
}

#[no_mangle]
pub extern "C" fn lookup(voice: bool, exact_only: bool) -> u32 {
    INDEX.with_borrow(|index| {
        let text = &index.bytes;
        if let Some(ids) = index.exact.get(text) { return rank(ids, voice).1; }
        if exact_only { return 0; }
        text.iter().enumerate()
            .filter(|&(_, &byte)| byte == b' ')
            .filter_map(|(end, _)| index.queries.get(&text[..end]))
            .map(|ids| rank(ids, voice))
            .min().map_or(0, |(_, id)| id)
    })
}
