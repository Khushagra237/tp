const socket = io();
let canvas, ctx;
let currentRoom = null;
let playerId = null;
let playerName = '';
let gameState = null;
let animationFrame = null;

// Canvas setup
document.addEventListener('DOMContentLoaded', () => {
    canvas = document.getElementById('gameCanvas');
    ctx = canvas.getContext('2d');
    canvas.width = 600;
    canvas.height = 600;
    
    // Keyboard controls
    document.addEventListener('keydown', handleKeyPress);
});

function handleKeyPress(e) {
    if (!currentRoom || !gameState || gameState.gameState !== 'playing') return;
    
    const keyDirections = {
        'ArrowUp': 'UP',
        'ArrowDown': 'DOWN',
        'ArrowLeft': 'LEFT',
        'ArrowRight': 'RIGHT'
    };
    
    if (keyDirections[e.key]) {
        e.preventDefault();
        socket.emit('playerInput', {
            roomCode: currentRoom,
            direction: keyDirections[e.key]
        });
    }
}

// Game creation
function createGame() {
    const name = document.getElementById('createName').value.trim();
    if (!name) {
        showError('Please enter your name');
        return;
    }
    
    playerName = name;
    socket.emit('createRoom', playerName);
}

function joinGame() {
    const name = document.getElementById('joinName').value.trim();
    const roomCode = document.getElementById('roomCode').value.trim().toUpperCase();
    
    if (!name) {
        showError('Please enter your name');
        return;
    }
    
    if (!roomCode) {
        showError('Please enter a room code');
        return;
    }
    
    playerName = name;
    socket.emit('joinRoom', { roomCode, playerName });
}

function showError(message) {
    const errorEl = document.getElementById('error-message');
    errorEl.textContent = message;
    setTimeout(() => {
        errorEl.textContent = '';
    }, 3000);
}

// Socket event handlers
socket.on('roomCreated', (data) => {
    currentRoom = data.roomCode;
    playerId = data.playerId;
    document.getElementById('roomCodeDisplay').textContent = currentRoom;
    showScreen('game');
});

socket.on('roomJoined', (data) => {
    currentRoom = data.roomCode;
    playerId = data.playerId;
    document.getElementById('roomCodeDisplay').textContent = currentRoom;
    showScreen('game');
});

socket.on('playerJoined', (data) => {
    addChatMessage(`${data.name} joined the game!`, 'System');
});

socket.on('gameState', (state) => {
    gameState = state;
    updateScoreboard(state.snakes);
    drawGame(state);
});

socket.on('newMessage', (data) => {
    addChatMessage(data.message, data.playerName, data.timestamp);
});

socket.on('playerLeft', (playerId) => {
    addChatMessage('A player left the game', 'System');
});

socket.on('error', (message) => {
    showError(message);
});

// Game rendering
function drawGame(state) {
    if (!ctx) return;
    
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    // Draw grid
    const cellSize = canvas.width / state.gridSize;
    ctx.strokeStyle = '#333';
    ctx.lineWidth = 0.5;
    
    for (let i = 0; i <= state.gridSize; i++) {
        ctx.beginPath();
        ctx.moveTo(i * cellSize, 0);
        ctx.lineTo(i * cellSize, canvas.height);
        ctx.stroke();
        
        ctx.beginPath();
        ctx.moveTo(0, i * cellSize);
        ctx.lineTo(canvas.width, i * cellSize);
        ctx.stroke();
    }
    
    // Draw food
    state.food.forEach(food => {
        ctx.fillStyle = '#FFD700';
        ctx.beginPath();
        ctx.arc(
            food.x * cellSize + cellSize/2,
            food.y * cellSize + cellSize/2,
            cellSize/3,
            0,
            Math.PI * 2
        );
        ctx.fill();
    });
    
    // Draw power-ups
    state.powerUps.forEach(powerUp => {
        switch(powerUp.type) {
            case 'speed':
                ctx.fillStyle = '#3498db';
                break;
            case 'invincible':
                ctx.fillStyle = '#f1c40f';
                break;
            case 'score':
                ctx.fillStyle = '#e74c3c';
                break;
        }
        
        ctx.beginPath();
        ctx.arc(
            powerUp.x * cellSize + cellSize/2,
            powerUp.y * cellSize + cellSize/2,
            cellSize/3,
            0,
            Math.PI * 2
        );
        ctx.fill();
        
        // Add symbol
        ctx.fillStyle = 'white';
        ctx.font = `${cellSize/3}px Arial`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        
        let symbol = '';
        switch(powerUp.type) {
            case 'speed': symbol = '⚡'; break;
            case 'invincible': symbol = '🛡️'; break;
            case 'score': symbol = '⭐'; break;
        }
        ctx.fillText(symbol, powerUp.x * cellSize + cellSize/2, powerUp.y * cellSize + cellSize/2);
    });
    
    // Draw snakes
    state.snakes.forEach(snake => {
        if (!snake.isAlive) {
            ctx.fillStyle = '#666';
        } else {
            ctx.fillStyle = snake.color;
            
            // Check for power-up effects
            if (snake.powerUp === 'invincible' && snake.powerUpEndTime > Date.now()) {
                ctx.strokeStyle = 'gold';
                ctx.lineWidth = 3;
            }
        }
        
        snake.body.forEach((segment, index) => {
            const x = segment.x * cellSize;
            const y = segment.y * cellSize;
            
            if (index === 0) {
                // Head
                ctx.fillStyle = snake.isAlive ? snake.color : '#666';
                ctx.fillRect(x + 2, y + 2, cellSize - 4, cellSize - 4);
                
                // Draw eyes
                ctx.fillStyle = 'white';
                const eyeSize = cellSize / 6;
                if (snake.direction === 'RIGHT') {
                    ctx.fillRect(x + cellSize - eyeSize*2, y + eyeSize, eyeSize, eyeSize);
                    ctx.fillRect(x + cellSize - eyeSize*2, y + cellSize - eyeSize*2, eyeSize, eyeSize);
                } else if (snake.direction === 'LEFT') {
                    ctx.fillRect(x + eyeSize, y + eyeSize, eyeSize, eyeSize);
                    ctx.fillRect(x + eyeSize, y + cellSize - eyeSize*2, eyeSize, eyeSize);
                } else if (snake.direction === 'UP') {
                    ctx.fillRect(x + eyeSize, y + eyeSize, eyeSize, eyeSize);
                    ctx.fillRect(x + cellSize - eyeSize*2, y + eyeSize, eyeSize, eyeSize);
                } else if (snake.direction === 'DOWN') {
                    ctx.fillRect(x + eyeSize, y + cellSize - eyeSize*2, eyeSize, eyeSize);
                    ctx.fillRect(x + cellSize - eyeSize*2, y + cellSize - eyeSize*2, eyeSize, eyeSize);
                }
            } else {
                // Body
                ctx.fillStyle = snake.isAlive ? snake.color : '#666';
                ctx.globalAlpha = 1 - (index / snake.body.length) * 0.5;
                ctx.fillRect(x + 4, y + 4, cellSize - 8, cellSize - 8);
                ctx.globalAlpha = 1;
            }
        });
    });
    
    // Draw game over overlay if needed
    if (state.gameState === 'ended') {
        ctx.fillStyle = 'rgba(0,0,0,0.7)';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        
        ctx.fillStyle = 'white';
        ctx.font = '30px Arial';
        ctx.textAlign = 'center';
        ctx.fillText('GAME OVER', canvas.width/2, canvas.height/2);
        
        // Show winner
        const aliveSnakes = state.snakes.filter(s => s.isAlive);
        if (aliveSnakes.length === 1) {
            ctx.font = '20px Arial';
            ctx.fillText(`${aliveSnakes[0].name} wins!`, canvas.width/2, canvas.height/2 + 40);
        }
    }
}

function updateScoreboard(snakes) {
    const scoreboard = document.getElementById('scoreboard');
    scoreboard.innerHTML = '';
    
    snakes.sort((a, b) => b.score - a.score).forEach(snake => {
        const scoreItem = document.createElement('div');
        scoreItem.className = `score-item ${snake.isAlive ? 'alive' : 'dead'}`;
        scoreItem.style.backgroundColor = snake.color;
        
        let powerUpText = '';
        if (snake.powerUp && snake.powerUpEndTime > Date.now()) {
            const timeLeft = Math.ceil((snake.powerUpEndTime - Date.now()) / 1000);
            powerUpText = `<span class="powerup-badge">⚡${timeLeft}s</span>`;
        }
        
        scoreItem.innerHTML = `
            ${snake.name}: ${snake.score} ${powerUpText}
        `;
        scoreboard.appendChild(scoreItem);
    });
}

function addChatMessage(message, playerName, timestamp = Date.now()) {
    const chatMessages = document.getElementById('chatMessages');
    const messageEl = document.createElement('div');
    messageEl.className = 'message';
    
    const time = new Date(timestamp).toLocaleTimeString();
    
    messageEl.innerHTML = `
        <span class="player-name">${playerName}</span>
        <span class="timestamp">${time}</span>
        <div class="text">${message}</div>
    `;
    
    chatMessages.appendChild(messageEl);
    chatMessages.scrollTop = chatMessages.scrollHeight;
}

function sendMessage() {
    const input = document.getElementById('chatInput');
    const message = input.value.trim();
    
    if (message && currentRoom) {
        socket.emit('sendMessage', {
            roomCode: currentRoom,
            message,
            playerName
        });
        input.value = '';
    }
}

// Handle Enter key in chat
document.getElementById('chatInput').addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
        sendMessage();
    }
});

function showScreen(screenId) {
    document.querySelectorAll('.screen').forEach(screen => {
        screen.classList.remove('active');
    });
    document.getElementById(screenId).classList.add('active');
}

function leaveGame() {
    if (currentRoom) {
        socket.leave(currentRoom);
        currentRoom = null;
    }
    showScreen('lobby');
}

function backToLobby() {
    leaveGame();
}

// Game loop for smooth animations
function gameLoop() {
    if (gameState) {
        drawGame(gameState);
    }
    animationFrame = requestAnimationFrame(gameLoop);
}

// Start game loop
gameLoop();