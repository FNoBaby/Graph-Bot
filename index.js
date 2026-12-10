const { Client, GatewayIntentBits, SlashCommandBuilder, EmbedBuilder, AttachmentBuilder } = require('discord.js');
const { ChartJSNodeCanvas } = require('chartjs-node-canvas');
require('dotenv').config();
const { uploadToZipline, getFolderId, ziplineEnabled } = require('./lib/zipline');

// Initialize Discord client
const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent
    ]
});

// Chart configuration
const width = 800;
const height = 600;
const chartJSNodeCanvas = new ChartJSNodeCanvas({ 
    width, 
    height,
    backgroundColor: '#FFFFFF' // White background for better text visibility
});

// Bot ready event
client.once('ready', () => {
    console.log(`✅ ${client.user.tag} is online and ready!`);
    
    // Set bot status and activity
    client.user.setPresence({
        status: 'online',
        activities: [{
            name: 'generating graphs 📊',
            type: 0 // PLAYING activity type
        }]
    });
    
    console.log(`🎯 Status set to: Playing generating graphs 📊`);
    registerSlashCommands();

    if (ziplineEnabled) {
        getFolderId()
            .then(id => console.log(`🗄️ Zipline storage ready (folder id: ${id})`))
            .catch(err => console.error('❌ Zipline setup failed:', err.message));
    } else {
        console.log('ℹ️ Zipline storage disabled (set ZIPLINE_URL and ZIPLINE_TOKEN to enable)');
    }
});

// Register slash commands
async function registerSlashCommands() {
    const commands = [
        new SlashCommandBuilder()
            .setName('graph')
            .setDescription('Create a meme graph')
            .addStringOption(option =>
                option.setName('name')
                    .setDescription('Title of your meme graph')
                    .setRequired(true)
            )
            .addStringOption(option =>
                option.setName('x_axis')
                    .setDescription('X-axis title (e.g., "Time I spend procrastinating")')
                    .setRequired(true)
            )
            .addStringOption(option =>
                option.setName('y_axis')
                    .setDescription('Y-axis title (e.g., "My productivity level")')
                    .setRequired(true)
            )
            .addStringOption(option =>
                option.setName('direction')
                    .setDescription('Graph trend')
                    .setRequired(true)
                    .addChoices(
                        { name: 'Upwards 📈', value: 'upwards' },
                        { name: 'Downwards 📉', value: 'downwards' }
                    )
            )
            .addStringOption(option =>
                option.setName('type')
                    .setDescription('Graph type')
                    .setRequired(false)
                    .addChoices(
                        { name: 'Line Chart', value: 'line' },
                        { name: 'Bar Chart', value: 'bar' },
                        { name: 'Area Chart', value: 'area' },
                        { name: 'Pie Chart 🥧', value: 'pie' }
                    )
            )
            .addStringOption(option =>
                option.setName('percentages')
                    .setDescription('For pie charts: percentages (e.g., "Sleep: 40, Gaming: 35, Work: 25")')
                    .setRequired(false)
            )
    ];

    try {
        console.log('🔄 Registering slash commands...');
        await client.application.commands.set(commands);
        console.log('✅ Slash commands registered successfully!');
    } catch (error) {
        console.error('❌ Error registering slash commands:', error);
    }
}

// Handle slash command interactions
client.on('interactionCreate', async (interaction) => {
    if (!interaction.isChatInputCommand()) return;

    if (interaction.commandName === 'graph') {
        await interaction.deferReply();

        try {
            const graphName = interaction.options.getString('name');
            const xAxisTitle = interaction.options.getString('x_axis');
            const yAxisTitle = interaction.options.getString('y_axis');
            const direction = interaction.options.getString('direction');
            const graphType = interaction.options.getString('type') || 'line';
            const percentages = interaction.options.getString('percentages');

            let graphBuffer;
            
            if (graphType === 'pie') {
                // Handle pie chart
                if (!percentages) {
                    // Generate random meme percentages
                    const memeData = generateMemePieData(xAxisTitle, yAxisTitle);
                    graphBuffer = await createPieChart(graphName, memeData);
                } else {
                    // Parse user percentages
                    const pieData = parsePiePercentages(percentages);
                    graphBuffer = await createPieChart(graphName, pieData);
                }
            } else {
                // Handle regular charts with meme data
                const memeData = generateMemeData(xAxisTitle, yAxisTitle, direction, 8);
                graphBuffer = await createGraph(graphName, xAxisTitle, yAxisTitle, memeData.labels, memeData.values, graphType, direction);
            }
            
            // Create embed
            const embed = new EmbedBuilder()
                .setTitle(`📊 ${graphName}`)
                .setDescription(graphType === 'pie' 
                    ? `**Pie Chart Breakdown**\n🥧 *Perfect for those life choices we all make*`
                    : `**X-Axis:** ${xAxisTitle}\n**Y-Axis:** ${yAxisTitle}\n**Trend:** ${direction === 'upwards' ? '📈 Going up!' : '📉 Going down!'}\n**Type:** ${graphType}`
                )
                .setColor(graphType === 'pie' ? 0xFFA500 : (direction === 'upwards' ? 0x00FF00 : 0xFF6B6B))
                .setFooter({ text: 'Meme graphs for the win! 🎯' })
                .setTimestamp();

            // Upload to Zipline first and use the hosted image.
            // Fall back to a Discord attachment if Zipline is disabled or the upload fails.
            let stored = null;
            if (ziplineEnabled) {
                try {
                    stored = await uploadToZipline(graphBuffer, `graph-${interaction.id}.png`);
                } catch (err) {
                    console.error('Zipline upload failed, falling back to attachment:', err.message);
                }
            }

            if (stored) {
                embed.setURL(stored.url).setImage(stored.rawUrl);
                await interaction.editReply({ embeds: [embed] });
            } else {
                embed.setImage('attachment://graph.png');
                const attachment = new AttachmentBuilder(graphBuffer, { name: 'graph.png' });
                await interaction.editReply({ embeds: [embed], files: [attachment] });
            }

        } catch (error) {
            console.error('Error creating graph:', error);
            await interaction.editReply({
                content: '❌ Oops! Something went wrong creating your meme graph.\n\n' +
                        '**Examples:**\n' +
                        '• Name: `"My Life Choices"`\n' +
                        '• X-axis: `"Time spent on TikTok"`\n' +
                        '• Y-axis: `"My Attention Span"`\n' +
                        '• For pie charts: `"Gaming: 40, Sleep: 30, Regret: 30"`'
            });
        }
    }
});

// Generate meme-friendly data based on direction
function generateMemeData(xTitle, yTitle, direction, count = 8) {
    const labels = [];
    const values = [];
    
    // Create funny progression labels based on time/progression
    const progressions = [
        "Start", "Getting into it", "Feeling good", "Peak moment", 
        "Reality hits", "Questioning choices", "Full commitment", "The end"
    ];
    
    for (let i = 0; i < count; i++) {
        labels.push(progressions[i] || `Point ${i + 1}`);
        
        if (direction === 'upwards') {
            // Generate increasing trend with some realistic meme progression
            const baseValue = 10 + (i * 15);
            const randomFactor = Math.random() * 10 - 5; // -5 to +5
            values.push(Math.max(5, Math.round(baseValue + randomFactor)));
        } else {
            // Generate decreasing trend - perfect for memes about declining motivation
            const baseValue = 100 - (i * 12);
            const randomFactor = Math.random() * 8 - 4; // -4 to +4
            values.push(Math.max(5, Math.round(baseValue + randomFactor)));
        }
    }
    
    return { labels, values };
}

// Generate funny pie chart data
function generateMemePieData(category1, category2) {
    const memeCategories = [
        { name: category1, percentage: Math.random() * 30 + 20 }, // 20-50%
        { name: category2, percentage: Math.random() * 30 + 20 }, // 20-50%
        { name: "Existential Crisis", percentage: Math.random() * 15 + 5 }, // 5-20%
        { name: "Regret", percentage: 0 } // Will be calculated
    ];
    
    // Calculate remaining percentage for "Regret"
    const usedPercentage = memeCategories.slice(0, 3).reduce((sum, cat) => sum + cat.percentage, 0);
    memeCategories[3].percentage = Math.max(5, 100 - usedPercentage);
    
    // Normalize to ensure total is 100%
    const total = memeCategories.reduce((sum, cat) => sum + cat.percentage, 0);
    memeCategories.forEach(cat => {
        cat.percentage = Math.round((cat.percentage / total) * 100);
    });
    
    return memeCategories;
}

// Parse user-provided pie chart percentages
function parsePiePercentages(percentageString) {
    const categories = [];
    const pairs = percentageString.split(',');
    
    for (const pair of pairs) {
        const parts = pair.trim().split(':');
        if (parts.length === 2) {
            const name = parts[0].trim();
            const percentage = parseInt(parts[1].trim());
            if (!isNaN(percentage)) {
                categories.push({ name, percentage });
            }
        }
    }
    
    // Normalize percentages to add up to 100%
    const total = categories.reduce((sum, cat) => sum + cat.percentage, 0);
    if (total > 0) {
        categories.forEach(cat => {
            cat.percentage = Math.round((cat.percentage / total) * 100);
        });
    }
    
    return categories;
}

// Create pie chart
async function createPieChart(title, data) {
    const colors = [
        'rgba(255, 99, 132, 0.8)',   // Red
        'rgba(54, 162, 235, 0.8)',   // Blue  
        'rgba(255, 205, 86, 0.8)',   // Yellow
        'rgba(75, 192, 192, 0.8)',   // Teal
        'rgba(153, 102, 255, 0.8)',  // Purple
        'rgba(255, 159, 64, 0.8)',   // Orange
        'rgba(201, 203, 207, 0.8)',  // Grey
        'rgba(255, 99, 255, 0.8)'    // Pink
    ];
    
    const configuration = {
        type: 'pie',
        data: {
            labels: data.map(item => `${item.name} (${item.percentage}%)`),
            datasets: [{
                data: data.map(item => item.percentage),
                backgroundColor: colors.slice(0, data.length),
                borderColor: colors.slice(0, data.length).map(color => color.replace('0.8', '1')),
                borderWidth: 2
            }]
        },
        options: {
            responsive: true,
            plugins: {
                title: {
                    display: true,
                    text: title,
                    font: {
                        size: 20,
                        weight: 'bold'
                    },
                    color: '#000000' // Black text on white background
                },
                legend: {
                    display: true,
                    position: 'bottom',
                    labels: {
                        font: {
                            size: 12
                        },
                        padding: 20,
                        color: '#000000' // Black text for legend
                    }
                }
            },
            layout: {
                padding: 20
            },
            elements: {
                arc: {
                    borderWidth: 2
                }
            }
        },
        plugins: [{
            id: 'background',
            beforeDraw: (chart) => {
                const ctx = chart.canvas.getContext('2d');
                ctx.save();
                ctx.globalCompositeOperation = 'destination-over';
                ctx.fillStyle = '#FFFFFF';
                ctx.fillRect(0, 0, chart.canvas.width, chart.canvas.height);
                ctx.restore();
            }
        }]
    };

    return await chartJSNodeCanvas.renderToBuffer(configuration);
}

// Create graph using Chart.js
async function createGraph(title, xLabel, yLabel, xData, yData, type, direction) {
    // Ensure data arrays are the same length
    const minLength = Math.min(xData.length, yData.length);
    const labels = xData.slice(0, minLength);
    const data = yData.slice(0, minLength);

    // Color scheme based on direction
    const colors = {
        upwards: {
            background: 'rgba(76, 175, 80, 0.2)',
            border: 'rgba(76, 175, 80, 1)',
            point: 'rgba(76, 175, 80, 1)'
        },
        downwards: {
            background: 'rgba(244, 67, 54, 0.2)',
            border: 'rgba(244, 67, 54, 1)',
            point: 'rgba(244, 67, 54, 1)'
        }
    };

    const colorScheme = colors[direction];

    const configuration = {
        type: type === 'area' ? 'line' : type,
        data: {
            labels: labels,
            datasets: [{
                label: yLabel,
                data: data,
                backgroundColor: colorScheme.background,
                borderColor: colorScheme.border,
                pointBackgroundColor: colorScheme.point,
                borderWidth: 3,
                pointRadius: 5,
                pointHoverRadius: 7,
                fill: type === 'area',
                tension: type === 'line' || type === 'area' ? 0.4 : 0
            }]
        },
        options: {
            responsive: true,
            plugins: {
                title: {
                    display: true,
                    text: title,
                    font: {
                        size: 18,
                        weight: 'bold'
                    },
                    color: '#000000' // Black text on white background
                },
                legend: {
                    display: true,
                    position: 'top',
                    labels: {
                        color: '#000000' // Black text for legend
                    }
                }
            },
            scales: {
                x: {
                    display: true,
                    title: {
                        display: true,
                        text: xLabel,
                        font: {
                            size: 14,
                            weight: 'bold'
                        },
                        color: '#000000' // Black text for axis titles
                    },
                    grid: {
                        color: 'rgba(0, 0, 0, 0.2)' // Slightly darker grid lines
                    },
                    ticks: {
                        color: '#000000' // Black text for axis labels
                    }
                },
                y: {
                    display: true,
                    title: {
                        display: true,
                        text: yLabel,
                        font: {
                            size: 14,
                            weight: 'bold'
                        },
                        color: '#000000' // Black text for axis titles
                    },
                    grid: {
                        color: 'rgba(0, 0, 0, 0.2)' // Slightly darker grid lines
                    },
                    ticks: {
                        color: '#000000' // Black text for axis labels
                    }
                }
            },
            elements: {
                point: {
                    hoverRadius: 8
                }
            },
            layout: {
                padding: 20
            }
        },
        plugins: [{
            id: 'background',
            beforeDraw: (chart) => {
                const ctx = chart.canvas.getContext('2d');
                ctx.save();
                ctx.globalCompositeOperation = 'destination-over';
                ctx.fillStyle = '#FFFFFF';
                ctx.fillRect(0, 0, chart.canvas.width, chart.canvas.height);
                ctx.restore();
            }
        }]
    };

    return await chartJSNodeCanvas.renderToBuffer(configuration);
}

// Login to Discord
client.login(process.env.DISCORD_TOKEN);
