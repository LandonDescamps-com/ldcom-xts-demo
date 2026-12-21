// The tooling and object drop-downs on the main page show the names set on the Configuration page
// (GVL_Xts.stConfig.aTooling[*].sName, aObject[*].sName); the fixed list in the page is only the first fill.
(function () {
	var ROOT = '%s%ADS.PLC1.GVL_Xts.stConfig::';
	var TARGETS = { aTooling: ['Xts_ToolingSelect'], aObject: ['Xts_ObjectSelect', 'Xts_ObjectSelect23', 'Xts_ObjectSelect34'] };
	var FIRST = { Xts_ObjectSelect23: 'Off (Two Pairs)' };		// entry 0 there means: no object, no train
	var names = {};
	function apply(list) {
		if (!names[list]) return;
		TARGETS[list].forEach(function (id) {
			var combobox = TcHmi.Controls.get(id);
			if (!combobox || !combobox.setSrcData) return;
			combobox.setSrcData(names[list].map(function (name, i) {
				return { id: i, text: (i === 0 && FIRST[id]) || name || ('#' + i) };
			}));
		});
	}
	function watch(list) {
		new TcHmi.Symbol(ROOT + list + '%/s%').watch(function (d) {
			if (d.error !== TcHmi.Errors.NONE || !Array.isArray(d.value)) return;
			var now = d.value.map(function (entry) { return entry && entry.sName; });
			if (JSON.stringify(now) === JSON.stringify(names[list])) return;
			names[list] = now;
			apply(list);
		});
	}
	TcHmi.EventProvider.register('onInitialized', function () {
		Object.keys(TARGETS).forEach(function (list) {
			watch(list);
			// the main page may be loaded after the names arrived: fill again when a drop-down is attached
			TARGETS[list].forEach(function (id) {
				TcHmi.EventProvider.register(id + '.onAttached', function () { apply(list); });
			});
		});
	});
})();
