import subprocess, time, json, urllib.request, os, sys

profile_dir = r"C:\Users\amr22\AppData\Local\Temp\chrome_debug"
dap_path = r"C:\Users\amr22\AppData\Local\Google\Chrome\User Data\DevToolsActivePort"
chrome_path = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
url = "http://127.0.0.1:5000/"

args = [
    chrome_path,
    "--remote-debugging-port=9222",
    "--remote-allow-origins=*",
    f"--user-data-dir={profile_dir}",
    "--headless=new",
    url
]

print("Launching Chrome headless with CDP on port 9222...")
proc = subprocess.Popen(args)

connected = False
for i in range(15):
    time.sleep(1)
    try:
        with urllib.request.urlopen("http://127.0.0.1:9222/json/version", timeout=2) as r:
            info = json.loads(r.read())
            ws = info.get("webSocketDebuggerUrl", "").replace("ws://127.0.0.1:9222", "")
            content = f"9222\n{ws}\n"
            with open(dap_path, "w") as f:
                f.write(content)
            print("Chrome CDP ready. DevToolsActivePort written:")
            print(content.strip())
            connected = True
            break
    except Exception as e:
        pass

if not connected:
    print("Failed to connect to CDP")
    sys.exit(1)

# Keep process alive
try:
    proc.wait()
except KeyboardInterrupt:
    proc.terminate()
