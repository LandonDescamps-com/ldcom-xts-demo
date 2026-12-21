// GO button colour by what the next press does (PLC: stHmi.nGoColor, text stHmi.sGoLabel):
// 0 grey (nothing to do now), 1 yellow Reset, 2 violet Load, 3 orange Clamp, 4 green Go.
(function () {
	var SYMBOL = '%s%ADS.PLC1.GVL_Xts.stHmi::nGoColor%/s%';
	var COLORS = { 0: ['#9AA7B4', '#FFFFFF'], 1: ['#F2B705', '#1F2937'], 2: ['#7C3AED', '#FFFFFF'],
		3: ['#F97316', '#FFFFFF'], 4: ['#22A447', '#FFFFFF'] };
	var last = null;
	function apply(value) {
		var c = COLORS[value] || COLORS[0], button = TcHmi.Controls.get('Xts_Go');
		if (!button || value === last) return;
		button.setBackgroundColor({ color: c[0] });
		button.setTextColor({ color: c[1] });
		last = value;
	}
	TcHmi.EventProvider.register('onInitialized', function () {
		new TcHmi.Symbol(SYMBOL).watch(function (data) {
			if (data.error === TcHmi.Errors.NONE) apply(data.value);
		});
		// the main page may be (re)loaded after the first value: apply again when Xts_Go is attached
		TcHmi.EventProvider.register('Xts_Go.onAttached', function () { var v = last; last = null; if (v !== null) apply(v); });
	});
})();
