@echo off
title Allow HMS through Windows Firewall (Admin)
echo Adding firewall rule so office devices can reach this PC on port 3000...
netsh advfirewall firewall add rule name="Asalan HMS Port 3000 (TCP)" dir=in action=allow protocol=TCP localport=3000
echo.
echo Done. You can close this window.
pause
