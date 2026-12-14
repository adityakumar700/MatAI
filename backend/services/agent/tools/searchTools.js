import axios from 'axios'
import { tool } from '@langchain/core/tools'
import { z } from 'zod'

const weatherCodeMap = {
    0: 'Clear sky (Sunny)',
    1: 'Mainly clear',
    2: 'Partly cloudy',
    3: 'Overcast',
    45: 'Foggy',
    48: 'Depositing rime fog',
    51: 'Light drizzle',
    53: 'Moderate drizzle',
    55: 'Dense drizzle',
    61: 'Slight rain',
    63: 'Moderate rain',
    65: 'Heavy rain',
    71: 'Slight snowfall',
    73: 'Moderate snowfall',
    75: 'Heavy snowfall',
    80: 'Slight rain showers',
    81: 'Moderate rain showers',
    82: 'Violent rain showers',
    95: 'Thunderstorm',
    96: 'Thunderstorm with slight hail',
    99: 'Thunderstorm with heavy hail'
}

export const getWeather = async (location) => {
    try {
        const geoRes = await axios.get(
            `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(location)}&count=1`,
            { timeout: 7000 }
        )
        const results = geoRes.data?.results
        if (!results || results.length === 0) {
            return { error: `Could not find geographical coordinates for location: "${location}".` }
        }

        const place = results[0]
        const weatherRes = await axios.get(
            `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m&timezone=auto`,
            { timeout: 7000 }
        )

        const current = weatherRes.data?.current
        if (!current) {
            return { error: `Could not retrieve live forecast for ${place.name}.` }
        }

        return {
            location: place.name,
            region: place.admin1 || '',
            country: place.country,
            temperature: `${current.temperature_2m}°C`,
            feels_like: `${current.apparent_temperature}°C`,
            condition: weatherCodeMap[current.weather_code] || 'Clear / Fair',
            humidity: `${current.relative_humidity_2m}%`,
            wind_speed: `${current.wind_speed_10m} km/h`,
            is_daytime: current.is_day === 1 ? 'Day' : 'Night',
            time: current.time
        }
    } catch (err) {
        console.error("Weather tool error:", err.message)
        return { error: `Failed to fetch live weather: ${err.message}` }
    }
}

export const searchNews = async (query = 'latest world news') => {
    try {
        const cleanQuery = query.trim() || 'latest news today'
        const res = await axios.get(
            `https://news.google.com/rss/search?q=${encodeURIComponent(cleanQuery)}&hl=en-US&gl=US&ceid=US:en`,
            {
                timeout: 9000,
                headers: {
                    'User-Agent': 'Mozilla/5.0 (compatible; MatAiBot/1.0)'
                }
            }
        )

        const xmlText = res.data
        const items = []
        const itemRegex = /<item>([\s\S]*?)<\/item>/g
        let match
        while ((match = itemRegex.exec(xmlText)) !== null && items.length < 8) {
            const itemContent = match[1]
            const titleMatch = /<title>([\s\S]*?)<\/title>/.exec(itemContent)
            const linkMatch = /<link>([\s\S]*?)<\/link>/.exec(itemContent)
            const pubDateMatch = /<pubDate>([\s\S]*?)<\/pubDate>/.exec(itemContent)
            const sourceMatch = /<source[^>]*>([\s\S]*?)<\/source>/.exec(itemContent)

            if (titleMatch) {
                items.push({
                    title: titleMatch[1].replace(/<!\[CDATA\[(.*?)\]\]>/g, '$1').trim(),
                    link: linkMatch ? linkMatch[1].trim() : '',
                    published: pubDateMatch ? pubDateMatch[1].trim() : '',
                    source: sourceMatch ? sourceMatch[1].trim() : 'News Source'
                })
            }
        }

        if (items.length === 0) {
            return { message: `No recent news articles found for "${query}".` }
        }

        return {
            query: cleanQuery,
            articleCount: items.length,
            articles: items
        }
    } catch (err) {
        console.error("News search error:", err.message)
        return { error: `Failed to fetch live news: ${err.message}` }
    }
}

export const searchWeb = async (query) => {
    try {
        const res = await axios.get(
            `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&format=json&utf8=&srlimit=5`,
            {
                timeout: 7000,
                headers: {
                    'User-Agent': 'MatAiBot/1.0 (https://github.com/adityakumar700/MatAI)'
                }
            }
        )
        const results = res.data?.query?.search || []
        if (results.length > 0) {
            return results.map(r => ({
                title: r.title,
                snippet: r.snippet.replace(/<[^>]*>/g, '').trim(),
                link: `https://en.wikipedia.org/wiki/${encodeURIComponent(r.title)}`
            }))
        }
        return { message: `No detailed encyclopedia results for "${query}".` }
    } catch (err) {
        console.error("Web search error:", err.message)
        return { error: `Web search failed: ${err.message}` }
    }
}

export const getWeatherTool = tool(
    async ({ location }) => {
        const data = await getWeather(location)
        return JSON.stringify(data)
    },
    {
        name: 'get_weather',
        description: 'Get current real-time live weather conditions, temperature, humidity, and forecast for any city or location.',
        schema: z.object({
            location: z.string().describe('The name of the city, region, or country, e.g. London, Delhi, Tokyo, New York')
        })
    }
)

export const searchNewsTool = tool(
    async ({ query }) => {
        const data = await searchNews(query)
        return JSON.stringify(data)
    },
    {
        name: 'search_news',
        description: 'Search for the latest breaking news headlines, current world events, and real-time updates today.',
        schema: z.object({
            query: z.string().describe('The news topic or query, e.g. "latest news today", "technology", "sports", "world news"')
        })
    }
)

export const searchWebTool = tool(
    async ({ query }) => {
        const data = await searchWeb(query)
        return JSON.stringify(data)
    },
    {
        name: 'search_web',
        description: 'Search the web and encyclopedia for factual background, topic summaries, definitions, and details.',
        schema: z.object({
            query: z.string().describe('The web search or knowledge topic query')
        })
    }
)

export const searchTools = [getWeatherTool, searchNewsTool, searchWebTool]

export const executeSearchTool = async (name, args) => {
    switch (name) {
        case 'get_weather':
            return await getWeather(args.location)
        case 'search_news':
            return await searchNews(args.query)
        case 'search_web':
            return await searchWeb(args.query)
        default:
            return { error: `Unknown tool: ${name}` }
    }
}
