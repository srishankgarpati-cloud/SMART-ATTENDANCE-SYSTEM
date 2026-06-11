document.addEventListener('DOMContentLoaded', () => {
    const video = document.getElementById('webcam');
    const overlayCanvas = document.getElementById('overlay-canvas');
    const statusDot = document.getElementById('status-dot');
    const statusLabel = document.getElementById('status-label');
    const logsBody = document.getElementById('realtime-logs-body');
    const manualRegForm = document.getElementById('manual-attendance-form');
    
    let stream = null;
    let detectionInterval = null;
    let isProcessing = false;
    let knownActiveRecords = new Set(); // Keep track of already logged check-ins in this session

    // Synthesize premium UI sound alerts using Web Audio API
    function playChime(isSuccess = true) {
        try {
            const AudioContext = window.AudioContext || window.webkitAudioContext;
            if (!AudioContext) return;
            
            const audioCtx = new AudioContext();
            
            if (isSuccess) {
                // Futuristic double chime (indigo/cyber style)
                const osc1 = audioCtx.createOscillator();
                const osc2 = audioCtx.createOscillator();
                const gain = audioCtx.createGain();
                
                osc1.type = 'sine';
                osc2.type = 'triangle';
                
                // Note 1
                osc1.frequency.setValueAtTime(523.25, audioCtx.currentTime); // C5
                osc2.frequency.setValueAtTime(659.25, audioCtx.currentTime); // E5
                
                gain.gain.setValueAtTime(0.1, audioCtx.currentTime);
                gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.4);
                
                osc1.connect(gain);
                osc2.connect(gain);
                gain.connect(audioCtx.destination);
                
                osc1.start();
                osc2.start();
                
                // Note 2 slightly offset
                setTimeout(() => {
                    try {
                        const osc3 = audioCtx.createOscillator();
                        const gain2 = audioCtx.createGain();
                        osc3.frequency.setValueAtTime(783.99, audioCtx.currentTime); // G5
                        gain2.gain.setValueAtTime(0.08, audioCtx.currentTime);
                        gain2.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.3);
                        osc3.connect(gain2);
                        gain2.connect(audioCtx.destination);
                        osc3.start();
                        osc3.stop(audioCtx.currentTime + 0.3);
                    } catch (e) {}
                }, 100);
                
                osc1.stop(audioCtx.currentTime + 0.45);
                osc2.stop(audioCtx.currentTime + 0.45);
            } else {
                // Deep error chime
                const osc = audioCtx.createOscillator();
                const gain = audioCtx.createGain();
                osc.type = 'sawtooth';
                osc.frequency.setValueAtTime(120, audioCtx.currentTime);
                osc.frequency.linearRampToValueAtTime(80, audioCtx.currentTime + 0.3);
                
                gain.gain.setValueAtTime(0.15, audioCtx.currentTime);
                gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.3);
                
                osc.connect(gain);
                gain.connect(audioCtx.destination);
                
                osc.start();
                osc.stop(audioCtx.currentTime + 0.35);
            }
        } catch (e) {
            console.error('Audio context error:', e);
        }
    }

    // Start Camera
    async function initCamera() {
        try {
            statusLabel.textContent = "Connecting webcam...";
            stream = await navigator.mediaDevices.getUserMedia({
                video: { width: 640, height: 480, facingMode: 'user' }
            });
            video.srcObject = stream;
            
            video.onloadedmetadata = () => {
                // Match display overlay dimensions with video feed dimensions
                resizeOverlay();
                window.addEventListener('resize', resizeOverlay);
                
                statusDot.className = "scanner-status-dot scanning";
                statusLabel.textContent = "Scanner Chamber Active";
                
                // Start polling frames for detection
                startFaceDetection();
            };
        } catch (err) {
            console.error('Webcam Access Error:', err);
            statusLabel.textContent = "Camera Error";
            statusDot.className = "scanner-status-dot bg-danger";
            showToast('Camera Error', 'Could not open camera stream. Please allow permission.', 'error');
        }
    }

    function resizeOverlay() {
        overlayCanvas.width = video.clientWidth;
        overlayCanvas.height = video.clientHeight;
    }

    function startFaceDetection() {
        // Capture a frame and run identification every 1000ms
        detectionInterval = setInterval(processScannerFrame, 1000);
    }

    async function processScannerFrame() {
        if (isProcessing) return;
        isProcessing = true;

        const hiddenCanvas = document.createElement('canvas');
        hiddenCanvas.width = 640;
        hiddenCanvas.height = 480;
        const ctx = hiddenCanvas.getContext('2d');
        
        // Mirror image frame back for server prediction
        ctx.save();
        ctx.translate(hiddenCanvas.width, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(video, 0, 0, hiddenCanvas.width, hiddenCanvas.height);
        ctx.restore();
        
        const frameBase64 = hiddenCanvas.toDataURL('image/jpeg', 0.8);

        try {
            const response = await fetch('/api/detect_face', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ image: frameBase64 })
            });
            const result = await response.json();

            if (result.success) {
                drawBoundingBoxes(result.faces);
                
                // Log newly marked students
                if (result.new_logs && result.new_logs.length > 0) {
                    result.new_logs.forEach(log => {
                        const key = `${log.roll_number}_${log.time}`;
                        if (!knownActiveRecords.has(key)) {
                            knownActiveRecords.add(key);
                            appendLogToTable(log);
                            playChime(true);
                            showToast('Attendance Logged', `${log.name} has been marked present.`, 'success');
                        }
                    });
                }
            } else {
                clearOverlay();
                statusLabel.textContent = result.message || "Scanning error...";
            }
        } catch (err) {
            console.error('Detection server communication error:', err);
            statusLabel.textContent = "Server connection lost";
            statusDot.className = "scanner-status-dot bg-danger";
        } finally {
            isProcessing = false;
        }
    }

    function clearOverlay() {
        const ctx = overlayCanvas.getContext('2d');
        ctx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
    }

    // Draws detected faces and bounding frames on screen
    function drawBoundingBoxes(faces) {
        const ctx = overlayCanvas.getContext('2d');
        ctx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);

        if (!faces || faces.length === 0) {
            statusLabel.textContent = "Scanning for faces...";
            return;
        }

        statusLabel.textContent = `Processing ${faces.length} face(s)...`;

        const scaleX = overlayCanvas.width / 640;
        const scaleY = overlayCanvas.height / 480;

        faces.forEach(face => {
            const [x, y, w, h] = face.rect;
            
            // Map coordinates (Note: video is mirrored in UI, so we must invert x-coordinate)
            // mirrored x position = videoWidth - x - boxWidth
            const mappedX = (640 - x - w) * scaleX;
            const mappedY = y * scaleY;
            const mappedW = w * scaleX;
            const mappedH = h * scaleY;

            // Choose color based on recognition status
            const color = face.recognized ? '#10b981' : '#ef4444'; // Neon Green or Neon Red
            
            // Draw box corners (Futuristic HUD styling)
            ctx.strokeStyle = color;
            ctx.lineWidth = 3;
            ctx.shadowBlur = 10;
            ctx.shadowColor = color;
            
            const offset = 10;
            
            // Draw custom corner bracket lines
            // Top Left
            ctx.beginPath();
            ctx.moveTo(mappedX, mappedY + offset);
            ctx.lineTo(mappedX, mappedY);
            ctx.lineTo(mappedX + offset, mappedY);
            ctx.stroke();

            // Top Right
            ctx.beginPath();
            ctx.moveTo(mappedX + mappedW - offset, mappedY);
            ctx.lineTo(mappedX + mappedW, mappedY);
            ctx.lineTo(mappedX + mappedW, mappedY + offset);
            ctx.stroke();

            // Bottom Left
            ctx.beginPath();
            ctx.moveTo(mappedX, mappedY + mappedH - offset);
            ctx.lineTo(mappedX, mappedY + mappedH);
            ctx.lineTo(mappedX + offset, mappedY + mappedH);
            ctx.stroke();

            // Bottom Right
            ctx.beginPath();
            ctx.moveTo(mappedX + mappedW - offset, mappedY + mappedH);
            ctx.lineTo(mappedX + mappedW, mappedY + mappedH);
            ctx.lineTo(mappedX + mappedW, mappedY + mappedH - offset);
            ctx.stroke();

            // Draw text tag
            ctx.shadowBlur = 0; // Disable shadow for font readability
            ctx.fillStyle = color;
            ctx.font = "bold 13px 'Outfit', sans-serif";
            
            let label = face.name;
            if (!face.recognized) {
                label = "Unknown Face";
            }
            
            // Background box for label text
            const textWidth = ctx.measureText(label).width;
            ctx.fillStyle = 'rgba(0,0,0,0.6)';
            ctx.fillRect(mappedX, mappedY - 24, textWidth + 14, 20);
            
            ctx.fillStyle = color;
            ctx.fillText(label, mappedX + 7, mappedY - 9);
        });
    }

    function appendLogToTable(log) {
        if (!logsBody) return;
        
        // Remove empty placeholder row if exists
        const emptyRow = logsBody.querySelector('.empty-placeholder');
        if (emptyRow) emptyRow.remove();

        const tr = document.createElement('tr');
        tr.style.opacity = '0';
        tr.style.transform = 'translateX(-20px)';
        tr.innerHTML = `
            <td><strong>${log.roll_number}</strong></td>
            <td>${log.name}</td>
            <td>${log.department}</td>
            <td>${log.time}</td>
            <td><span class="badge badge-success"><i class="fas fa-check"></i> Present</span></td>
        `;
        
        logsBody.insertBefore(tr, logsBody.firstChild);
        
        // Trigger entry animation
        setTimeout(() => {
            tr.style.transition = 'all 0.4s ease';
            tr.style.opacity = '1';
            tr.style.transform = 'translateX(0)';
        }, 50);
    }

    // Manual Attendance Trigger
    if (manualRegForm) {
        manualRegForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const submitBtn = manualRegForm.querySelector('button[type="submit"]');
            const rollInput = document.getElementById('manual_roll_number');
            const rollVal = rollInput.value.trim();

            if (!rollVal) return;

            submitBtn.disabled = true;
            submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i>';

            try {
                const response = await fetch('/api/attendance/manual', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ roll_number: rollVal })
                });
                const result = await response.json();

                if (result.success) {
                    if (result.already_marked) {
                        showToast('Already Checked In', result.message, 'info');
                    } else {
                        showToast('Attendance Logged', result.message, 'success');
                        playChime(true);
                        appendLogToTable({
                            roll_number: result.log.roll_number,
                            name: result.log.name,
                            department: result.log.department,
                            time: result.log.time,
                            status: 'Present'
                        });
                        rollInput.value = '';
                    }
                } else {
                    showToast('Invalid ID', result.message || 'Marking manual attendance failed.', 'error');
                    playChime(false);
                }
            } catch (err) {
                console.error(err);
                showToast('Server Error', 'Failed to connect to server.', 'error');
            } finally {
                submitBtn.disabled = false;
                submitBtn.innerHTML = '<i class="fas fa-plus"></i>';
            }
        });
    }

    // Initialize Camera on page load
    initCamera();

    // Cleanup camera tracks on page leave
    window.addEventListener('beforeunload', () => {
        if (detectionInterval) clearInterval(detectionInterval);
        if (stream) {
            stream.getTracks().forEach(track => track.stop());
        }
    });
});
