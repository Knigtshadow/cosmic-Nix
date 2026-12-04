// Flex GUI Pro - Nix Extensions panel
// Registered in E:\Nix\NixData\extensions and listed under Window > Extensions.
// Nix cannot run a CEP panel in its own engine, so this panel is the Nix-side
// entry point: it opens the real Flex GUI Pro panel in After Effects.

(function (thisObj) {
    var NAME = "Flex GUI Pro";
    var VERSION = "9.6.2";
    var BUNDLE = "com.flexguipro.ext";
    var HOSTS = "AEFT";
    var HAS_PPRO = false;
    var NIX_ROOT = "E:\\Nix";
    var CEP_ROOT = "C:\\Users\\amr22\\AppData\\Roaming\\Adobe\\CEP\\extensions";
    var AE = "E:\\Adobe Apps\\Adobe After Effects 2026\\Support Files\\AfterFX.exe";
    var PPRO = "E:\\Adobe Apps\\Adobe Premiere Pro 2026\\Adobe Premiere Pro.exe";
    var FLEX_PM = "C:\\Users\\amr22\\AppData\\Local\\CosmicNix\\FlexProductManager\\Flex Product Manager.exe";

    var EXT_DIR = NIX_ROOT + "\\NixData\\extensions\\" + BUNDLE;
    var CEP_DIR = CEP_ROOT + "\\" + BUNDLE;

    var win = (thisObj instanceof Panel)
        ? thisObj
        : new Window("palette", NAME + " - Nix Extensions", undefined, { resizeable: true });

    win.orientation = "column";
    win.alignChildren = ["fill", "top"];
    win.spacing = 8;
    win.margins = 10;

    var title = win.add("statictext", undefined, NAME + "  " + VERSION);
    var subtitle = win.add("statictext", undefined, "Nix extension  |  " + BUNDLE);

    var statusNix = win.add("statictext", undefined, "");
    var statusCep = win.add("statictext", undefined, "");
    var statusHost = win.add("statictext", undefined, "");
    var statusMsg = win.add("statictext", undefined, "Ready.");

    function refresh() {
        statusNix.text = new Folder(EXT_DIR).exists
            ? "Registered in Nix: yes"
            : "Registered in Nix: MISSING";
        statusCep.text = new Folder(CEP_DIR).exists
            ? "CEP bundle: found"
            : "CEP bundle: not found";
        statusHost.text = "Adobe host(s): " + HOSTS;
    }

    function runFile(path, label) {
        var f = new File(path);
        if (!f.exists) {
            statusMsg.text = "Missing: " + path;
            return;
        }
        try {
            var ok = f.execute();
            statusMsg.text = ok
                ? ("Opened " + label + ".")
                : ("Approve the Nix confirmation to open " + label + ".");
        } catch (e) {
            statusMsg.text = "Turn on Settings > Scripting & Expressions > Allow Scripts to Write Files and Access Network. (" + e.toString() + ")";
        }
    }

    var actions = win.add("panel", undefined, "Open");
    actions.orientation = "column";
    actions.alignChildren = ["fill", "top"];
    actions.spacing = 6;
    actions.margins = 10;

    var row1 = actions.add("group");
    row1.orientation = "row";
    row1.alignChildren = ["fill", "center"];
    var btnAe = row1.add("button", undefined, "Open in After Effects");
    btnAe.onClick = function () { runFile(AE, "After Effects"); };

    if (HAS_PPRO) {
        var btnPpro = row1.add("button", undefined, "Open in Premiere Pro");
        btnPpro.onClick = function () { runFile(PPRO, "Premiere Pro"); };
    }

    var btnPm = row1.add("button", undefined, "Flex Product Manager");
    btnPm.onClick = function () { runFile(FLEX_PM, "Flex Product Manager"); };

    var row2 = actions.add("group");
    row2.orientation = "row";
    row2.alignChildren = ["fill", "center"];
    var btnCep = row2.add("button", undefined, "Show CEP Folder");
    btnCep.onClick = function () { runFile(CEP_DIR, "CEP folder"); };
    var btnNix = row2.add("button", undefined, "Show Nix Registration");
    btnNix.onClick = function () { runFile(EXT_DIR, "Nix registration folder"); };
    var btnRefresh = row2.add("button", undefined, "Refresh");
    btnRefresh.onClick = refresh;

    var note = win.add("statictext", undefined,
        "After Effects opens Flex GUI Pro automatically (AutoVisible). " +
        "If it does not, choose Window > Extensions > Flex GUI Pro.");
    var note2 = win.add("statictext", undefined,
        "Nix shows this panel under Window > Extensions. The tray icon also has an Extensions menu.");

    var reg = win.add("panel", undefined, "Registration");
    reg.orientation = "column";
    reg.alignChildren = ["fill", "top"];
    reg.spacing = 2;
    reg.margins = 10;
    reg.add("statictext", undefined, "Nix: " + EXT_DIR);
    reg.add("statictext", undefined, "CEP: " + CEP_DIR);

    refresh();

    if (win instanceof Window) {
        win.center();
        win.show();
    } else {
        win.layout.layout(true);
        win.layout.resize();
    }
})(this);
