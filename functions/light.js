// functions/light.js
//
// The CPU setting for functions that do little work (mostly waiting on the
// database, email or push). Unset, a function reserves one full CPU, and a
// deploy starts a copy of every function it updates: about 30 CPUs together,
// past the project's regional quota ("Quota exceeded for total allowable CPU
// per project per region"), so deploys failed halfway.
//
// "gcf_gen1" gives a share that follows the memory: 1/6 CPU at 256 MiB, 1/3 at
// 512 MiB, 0.58 at 1 GiB. Below one CPU a copy handles one request at a time,
// so do NOT use this for functions many people call at once, or that keep a
// copy of data in memory to share between requests.
module.exports = { LIGHT: { cpu: "gcf_gen1", concurrency: 1 } };
