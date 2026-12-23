//! What the Rust runtime makes of a file, for the tests to compare with.
//!   oracle animation FILE        the animation that it reads
//!   oracle scene FILE FRAME...   what is on screen at these frames, one a line
fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let bytes = std::fs::read(&args[1]).unwrap();
    let anim = match if args[0] == "animation" { ygg_format::parse(&bytes) } else { ygg_format::decode(&bytes) } {
        Ok(it) => it,
        Err(e) => return println!("{e}"),
    };
    if args[0] == "animation" {
        return println!("{anim:?}");
    }
    for frame in &args[2..] {
        let fitted = ygg_core::Frame::fitted(&anim, anim.width as u32, anim.height as u32);
        println!("{:?}", ygg_core::evaluate(&fitted, frame.parse().unwrap()));
    }
}
