#!/bin/bash
cd "$(dirname "$0")"
if ! command -v node >/dev/null; then echo "Node.js is not installed. Download it free from https://nodejs.org then run this again."; read -p "Press Enter"; exit; fi
(sleep 2; open http://localhost:3000/admin.html 2>/dev/null || xdg-open http://localhost:3000/admin.html 2>/dev/null) &
node server.js
