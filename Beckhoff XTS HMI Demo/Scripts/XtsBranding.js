// Branding of the XTS demo pages: GVL_Xts.stConfig.nBranding (0 = LandonDescamps.com header,
// 1 = Beckhoff red header with the Beckhoff logo). Sets the class xts-brand-beckhoff on <html>; the colours are in
// Themes/Theme1/XtsStyle.css. The last value is kept in the browser so the page does not flash on reload.
(function () {
	var SYMBOL = '%s%ADS.PLC1.GVL_Xts.stConfig::nBranding%/s%';
	function apply(value) {
		document.documentElement.classList.toggle('xts-brand-beckhoff', Number(value) === 1);
		try { localStorage.setItem('xtsBranding', String(value)); } catch (e) { /* private mode */ }
	}
	try { apply(localStorage.getItem('xtsBranding') || 0); } catch (e) { /* private mode */ }
	TcHmi.EventProvider.register('onInitialized', function () {
		new TcHmi.Symbol(SYMBOL).watch(function (data) {
			if (data.error === TcHmi.Errors.NONE) apply(data.value);
		});
	});
})();
