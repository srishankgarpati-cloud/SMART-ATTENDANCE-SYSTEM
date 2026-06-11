document.addEventListener('DOMContentLoaded', () => {
    const regForm = document.getElementById('student-reg-form');
    const webcamSection = document.getElementById('webcam-section');
    const video = document.getElementById('webcam');
    const canvas = document.getElementById('capture-canvas');
    const captureBtn = document.getElementById('start-capture');
    const progressFill = document.getElementById('progress-fill');
    const progressText = document.getElementById('progress-text');
    const statusDot = document.getElementById('status-dot');
    const statusLabel = document.getElementById('status-label');
    const instructionText = document.getElementById('instruction-text');
    
    let stream = null;
    let registeredStudentId = null;
    let captureCount = 0;
    const requiredCaptures = 15;
    let isCapturing = false;
    let captureInterval = null;

    // Form submission (Save details first)
    if (regForm) {
        regForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            
            const submitBtn = regForm.querySelector('button[type="submit"]');
            submitBtn.disabled = true;
            submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Saving Details...';

            const formData = {
                roll_number: document.getElementById('roll_number').value,
                name: document.getElementById('name').value,
                department: document.getElementById('department').value,
                email: document.getElementById('email').value,
                mobile: document.getElementById('mobile').value
            };

            try {
                const response = await fetch('/api/students', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(formData)
                });
                const result = await response.json();

                if (result.success) {
                    registeredStudentId = result.student_id;
                    showToast('Success', 'Student details saved. Proceeding to face capture.', 'success');
                    
                    // Show webcam section and disable form
                    webcamSection.classList.remove('d-none');
                    webcamSection.scrollIntoView({ behavior: 'smooth' });
                    
                    // Disable all form inputs
                    const inputs = regForm.querySelectorAll('input, select, button');
                    inputs.forEach(input => input.disabled = true);
                    
                    // Start camera
                    startCamera();
                } else {
                    showToast('Registration Error', result.message || 'Failed to save student details.', 'error');
                    submitBtn.disabled = false;
                    submitBtn.innerHTML = '<i class="fas fa-user-plus"></i> Register Student';
                }
            } catch (err) {
                console.error(err);
                showToast('Server Error', 'Failed to connect to server.', 'error');
                submitBtn.disabled = false;
                submitBtn.innerHTML = '<i class="fas fa-user-plus"></i> Register Student';
            }
        });
    }

    // Camera Stream Management
    async function startCamera() {
        try {
            statusLabel.textContent = "Connecting camera...";
            stream = await navigator.mediaDevices.getUserMedia({ 
                video: { width: 640, height: 480, facingMode: 'user' } 
            });
            video.srcObject = stream;
            
            video.onloadedmetadata = () => {
                statusDot.className = "scanner-status-dot scanning";
                statusLabel.textContent = "Camera Active";
                captureBtn.disabled = false;
                instructionText.textContent = "Position your face in the center of the frame and click 'Start Capture'";
            };
        } catch (err) {
            console.error('Camera Error:', err);
            statusLabel.textContent = "Camera Error";
            statusDot.className = "scanner-status-dot bg-danger";
            showToast('Camera Error', 'Could not access the webcam. Check permissions.', 'error');
        }
    }

    function stopCamera() {
        if (stream) {
            stream.getTracks().forEach(track => track.stop());
        }
    }

    // Trigger Capture loop
    if (captureBtn) {
        captureBtn.addEventListener('click', () => {
            if (isCapturing) return;
            isCapturing = true;
            captureBtn.disabled = true;
            captureBtn.innerHTML = '<i class="fas fa-camera fa-spin"></i> Capturing...';
            captureCount = 0;
            
            // Start capturing frames
            captureInterval = setInterval(captureFrame, 800); // 800ms intervals gives student time to adjust pose
        });
    }

    // Capture single frame, encode base64, send to API
    async function captureFrame() {
        if (captureCount >= requiredCaptures) {
            clearInterval(captureInterval);
            finishRegistration();
            return;
        }

        const ctx = canvas.getContext('2d');
        // Mirror context so it matches mirrored video
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.save();
        ctx.translate(canvas.width, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        ctx.restore();
        
        const imageData = canvas.toDataURL('image/jpeg', 0.85);

        // UI Guidance hints
        const hints = [
            "Keep facing the camera",
            "Tilt your head slightly LEFT",
            "Tilt your head slightly RIGHT",
            "Look slightly UP",
            "Look slightly DOWN",
            "Smile slightly",
            "Keep expression neutral"
        ];
        
        const hintIdx = Math.floor(captureCount / 2) % hints.length;
        instructionText.textContent = `Instruction: ${hints[hintIdx]} (Stay still)`;

        try {
            const response = await fetch('/api/register_face', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    student_id: registeredStudentId,
                    image: imageData,
                    index: captureCount
                })
            });
            const result = await response.json();

            if (result.success) {
                captureCount++;
                const percentage = Math.round((captureCount / requiredCaptures) * 100);
                progressFill.style.width = `${percentage}%`;
                progressText.textContent = `${captureCount} / ${requiredCaptures} captures`;
                
                statusDot.className = "scanner-status-dot scanning";
                statusLabel.textContent = `Capturing: ${captureCount}/${requiredCaptures}`;
                
                if (result.complete) {
                    clearInterval(captureInterval);
                    finishRegistration();
                }
            } else {
                // Flash status dot red
                statusDot.className = "scanner-status-dot bg-danger";
                statusLabel.textContent = result.message || "Face not detected";
                instructionText.textContent = `Error: ${result.message}. Re-centering face...`;
            }
        } catch (err) {
            console.error('Frame upload error:', err);
            statusLabel.textContent = "Server Connection Error";
        }
    }

    // Finalize registration & train face model
    async function finishRegistration() {
        isCapturing = false;
        stopCamera();
        
        captureBtn.innerHTML = '<i class="fas fa-cog fa-spin"></i> Training AI Model...';
        instructionText.textContent = "Analyzing facial features and updating databases... Please wait.";
        
        try {
            const response = await fetch('/api/train_model', { method: 'POST' });
            const result = await response.json();
            
            if (result.success) {
                showToast('Success', 'Face registered and model trained successfully!', 'success');
                captureBtn.className = "btn-primary w-100 bg-success";
                captureBtn.innerHTML = '<i class="fas fa-check-circle"></i> Registration Complete';
                instructionText.textContent = "AI model successfully updated! Redirecting to student list...";
                
                setTimeout(() => {
                    window.location.href = '/students';
                }, 2000);
            } else {
                showToast('Training Error', result.message || 'Model training failed.', 'error');
                captureBtn.disabled = false;
                captureBtn.className = "btn-primary w-100";
                captureBtn.innerHTML = '<i class="fas fa-sync"></i> Retry AI Training';
                captureBtn.onclick = finishRegistration; // Bind retry
            }
        } catch (err) {
            console.error('Training trigger error:', err);
            showToast('Training Error', 'Failed to connect to training service.', 'error');
            captureBtn.disabled = false;
            captureBtn.className = "btn-primary w-100";
            captureBtn.innerHTML = '<i class="fas fa-sync"></i> Retry AI Training';
        }
    }
});
