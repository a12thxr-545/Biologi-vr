#!/usr/bin/env python3
import http.server
import socketserver
import os
import sys
import shutil
import socket
import ssl
import subprocess
import threading

DEFAULT_PORT = 8080
HTTPS_PORT = 8443
# Kept outside the project so the private key is never served
CERT_DIR = os.path.expanduser('~/.bioverse-vr-cert')

class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        # Enable CORS and disable cache during development
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Cache-Control', 'no-cache, no-store, must-revalidate')
        super().end_headers()

    def guess_type(self, path):
        if path.endswith('.js'):
            return 'application/javascript; charset=utf-8'
        if path.endswith('.html'):
            return 'text/html; charset=utf-8'
        if path.endswith('.css'):
            return 'text/css; charset=utf-8'
        return super().guess_type(path)

class ReusableTCPServer(socketserver.ThreadingTCPServer):
    # Browsers request ~20 ES modules in parallel. A single-threaded server
    # overflows its accept queue and drops one with ERR_CONNECTION_RESET.
    allow_reuse_address = True
    daemon_threads = True
    request_queue_size = 128

class SecureServer(ReusableTCPServer):
    """WebXR only starts on HTTPS (or localhost), so headsets need this one."""
    context = None

    def get_request(self):
        sock, address = super().get_request()
        # Handshake later, in the request's own thread, so one slow client
        # does not block the others
        return self.context.wrap_socket(sock, server_side=True, do_handshake_on_connect=False), address

    def handle_error(self, request, client_address):
        # Browsers drop connections while the certificate warning is showing
        if not isinstance(sys.exc_info()[1], (ssl.SSLError, ConnectionError)):
            super().handle_error(request, client_address)

def lan_ip():
    probe = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        probe.connect(('10.255.255.255', 1))  # sends nothing; picks the LAN interface
        return probe.getsockname()[0]
    except OSError:
        return None
    finally:
        probe.close()

def certificate(ip):
    """A self-signed certificate for this address, made once and reused."""
    cert = os.path.join(CERT_DIR, f'{ip}.crt')
    key = os.path.join(CERT_DIR, f'{ip}.key')
    if not (os.path.exists(cert) and os.path.exists(key)):
        openssl = shutil.which('openssl')
        if not openssl:
            return None
        os.makedirs(CERT_DIR, mode=0o700, exist_ok=True)
        subprocess.run([openssl, 'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '365',
                        '-keyout', key, '-out', cert, '-subj', '/CN=BioVerse VR',
                        '-addext', f'subjectAltName=IP:{ip},DNS:localhost'],
                       check=True, capture_output=True)
        os.chmod(key, 0o600)
    return cert, key

def start_https():
    """Serve the same files over HTTPS; returns the address for the headset."""
    ip = lan_ip()
    if not ip:
        return None
    try:
        files = certificate(ip)
        if not files:
            return None
        context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        context.load_cert_chain(*files)
    except (OSError, subprocess.CalledProcessError) as e:
        print(f"⚠️  เปิด HTTPS ไม่ได้: {e}")
        return None
    SecureServer.context = context
    for port in range(HTTPS_PORT, HTTPS_PORT + 10):
        try:
            server = SecureServer(("", port), Handler)
        except OSError:
            continue
        threading.Thread(target=server.serve_forever, daemon=True).start()
        return f'https://{ip}:{port}'
    return None

def run():
    os.chdir(os.path.dirname(os.path.abspath(__file__)))
    port = DEFAULT_PORT
    httpd = None

    for attempt in range(10):
        try:
            httpd = ReusableTCPServer(("", port), Handler)
            break
        except OSError as e:
            if e.errno == 48: # Address already in use
                print(f"⚠️  พอร์ต {port} กำลังถูกใช้งานอยู่ กำลังลองพอร์ต {port + 1}...")
                port += 1
            else:
                raise e

    if not httpd:
        print(f"❌ ไม่สามารถเปิดเซิร์ฟเวอร์ได้เนื่องจากพอร์ต 8080-8089 ถูกใช้งานทั้งหมด")
        sys.exit(1)

    headset_url = start_https()

    with httpd:
        print("\n" + "="*60)
        print("🧬 BioVerse VR: Biology Classroom & Lab Server Started")
        print("="*60)
        print(f"🌐 Local URL:    http://localhost:{port}")
        if headset_url:
            print(f"🥽 Meta Quest:   {headset_url}")
            print("                 (แว่นต้องอยู่ Wi-Fi เดียวกัน ครั้งแรกกด Advanced -> Proceed)")
        else:
            print("🥽 Meta Quest:   เปิด HTTPS ไม่ได้ (ต้องมี openssl และเชื่อมต่อเครือข่าย)")
        print(f"💻 Desktop Mode: เปิดผ่าน Chrome, Edge, Safari, Firefox ได้ทันที")
        print("="*60)
        print("กด Ctrl+C เพื่อหยุดการทำงาน\n")
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nShutting down server.")

if __name__ == '__main__':
    run()
