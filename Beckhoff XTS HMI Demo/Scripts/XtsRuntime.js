// TwinCAT system state in the page headers, like the XAE tray icon: green Run, blue Config, red Stop, yellow while
// the system changes state, grey without a connection. Reads the HMI server's ADS diagnostics (runtime PLC1) once a
// second and updates every element with data-xts-runtime.
(function () {
	var TEXT = { Run: 'Run', Config: 'Config Mode', Stop: 'Stopped', Error: 'Error', Invalid: 'Invalid' };
	function show(key, label) {
		document.querySelectorAll('[data-xts-runtime]').forEach(function (el) {
			el.setAttribute('data-state', key);
			var t = el.querySelector('.xts-rt-state');
			if (t) t.textContent = label;
		});
	}
	function poll() {
		TcHmi.Symbol.readEx2('%s%ADS.Diagnostics%/s%', function (data) {
			var rt = data.error === TcHmi.Errors.NONE && data.value && data.value.runtimes && data.value.runtimes.PLC1;
			if (!rt || rt.connectionState !== 'Good') { show('offline', 'No Connection'); return; }
			var s = rt.systemServiceAdsState;
			var key = s === 'Run' ? 'run' : s === 'Config' ? 'config'
				: (s === 'Stop' || s === 'Error' || s === 'Invalid') ? 'stop' : 'busy';
			show(key, TEXT[s] || s);
		});
	}
	TcHmi.EventProvider.register('onInitialized', function () { poll(); setInterval(poll, 1000); });
})();
