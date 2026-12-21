// Mismatch halo: when the PLC reports a configuration mismatch, the settings that cause it get a red halo (class
// xts-alert in Themes/Theme1/XtsStyle.css): it pulses three times, then stays red until the mismatch is gone.
//   bObjectTooSmall    - object of pair 1+2 too small for the tooling: tooling + that object selector, the tooling's
//                        clamp offset and minimum spacing, the object's size (bObject34TooSmall, bObject23TooSmall:
//                        the same for pair 3+4 and for the object between Movers 2 and 3)
//   bTrainNeedsSets    - a train is selected but the movers share one XTS parameter set: the middle object selector
//   bToolingBlocksMode - the tooling does not allow the selected mode: the mode button, the tooling selector and the
//                        tooling's 'allowed' checkbox for that mode
(function () {
	var ROOT = '%s%ADS.PLC1.GVL_Xts.';
	var MODE_BUTTON = { 1: 'Xts_ModeRandom', 2: 'Xts_ModeSpeed', 3: 'Xts_ModeForce', 4: 'Xts_ModeJog' };
	var MODE_ALLOW = { 1: 'AllowRandom', 2: 'AllowSpeed', 3: 'AllowForce', 4: 'AllowSpeed' };
	var lit = {};
	function read(path) {
		return new Promise(function (resolve) {
			TcHmi.Symbol.readEx2(ROOT + path + '%/s%', function (d) { resolve(d.error === TcHmi.Errors.NONE ? d.value : undefined); });
		});
	}
	async function poll() {
		var v = await Promise.all([read('stHmi::bObjectTooSmall'), read('stHmi::bToolingBlocksMode'), read('stHmi::nMode'),
			read('stConfig::nTooling'), read('stConfig::nObject'), read('stHmi::bObject34TooSmall'), read('stConfig::nObject34'),
			read('stHmi::bObject23TooSmall'), read('stConfig::nObject23'), read('stHmi::bTrainNeedsSets')]);
		var t = v[3] || 0, o = v[4] || 0, o34 = v[6] || 0, o23 = v[8] || 0, ids = [];
		if (v[7]) ids.push('Xts_ToolingSelect', 'Xts_ObjectSelect23', 'XtsConfig_ClampOffset_' + t, 'XtsConfig_MinSpacing_' + t,
			'XtsConfig_Size_' + o23);
		if (v[9]) ids.push('Xts_ObjectSelect23');
		if (v[0]) ids.push('Xts_ToolingSelect', 'Xts_ObjectSelect', 'XtsConfig_ClampOffset_' + t, 'XtsConfig_MinSpacing_' + t,
			'XtsConfig_Size_' + o);
		if (v[5]) ids.push('Xts_ToolingSelect', 'Xts_ObjectSelect34', 'XtsConfig_ClampOffset_' + t, 'XtsConfig_MinSpacing_' + t,
			'XtsConfig_Size_' + o34);
		if (v[1]) ids.push(MODE_BUTTON[v[2]] || 'Xts_ModeRandom', 'Xts_ToolingSelect', 'XtsConfig_' + (MODE_ALLOW[v[2]] || 'AllowRandom') + '_' + t);
		var want = {};
		ids.forEach(function (id) { want[id] = true; });
		Object.keys(lit).concat(ids).forEach(function (id) {
			var el = document.getElementById(id);
			if (!el) return;		// not on the current page
			if (want[id] && !el.classList.contains('xts-alert')) el.classList.add('xts-alert');		// new: pulses again
			if (!want[id]) el.classList.remove('xts-alert');
		});
		lit = want;
	}
	TcHmi.EventProvider.register('onInitialized', function () { poll(); setInterval(poll, 500); });
})();
