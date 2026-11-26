// Cosmic Nix - generated build wrapper
(function () {
  app.beginSuppressDialogs();
  $.evalFile(new File("D:\\AI projects\\Applications\\Cosmic_Nix\\backend\\renders\\ae_jobs\\job_1794774585\\build_20261115_222945.jsx"));
  try {
    var out = new File("D:\\AI projects\\Applications\\Cosmic_Nix\\backend\\renders\\ae_jobs\\job_1794774585\\project_20261115_222945.aep");
    app.project.save(out);
    $.writeln("PROJECT_SAVED: " + out.fsName);
  } catch (e) {
    $.writeln("PROJECT_SAVE_FAILED: " + e.message);
  }
  app.endSuppressDialogs();
  app.quit();
})();
