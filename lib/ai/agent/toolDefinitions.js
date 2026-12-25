
const TOOL_DEFINITIONS = [
  {
    name: "searchLeads",
    description:
      "Search CRM leads using a name, phone number, or lead status. Only returns leads the authenticated user is allowed to access.",
    parameters: {
      type: "object",
      properties: {
        search: {
          type: "string",
          description: "Search by lead name or other supported text fields.",
        },
        phone: {
          type: "string",
          description: "Search using the lead's phone number.",
        },
        status: {
          type: "string",
          description: "Filter leads by their current status.",
        },
        limit: {
          type: "integer",
          description: "Maximum number of leads to return. Maximum 50.",
        },
      },
      required: [],
      additionalProperties: false,
    },
  },
  {
    name: "getLeadDetails",
    description:
      "Get the details of a specific CRM lead using its MongoDB ID. Access is checked against the authenticated user's permissions.",
    parameters: {
      type: "object",
      properties: {
        leadId: {
          type: "string",
          description: "MongoDB ObjectId of the lead.",
        },
      },
      required: ["leadId"],
      additionalProperties: false,
    },
  },
  {
    name: "getLeadActivity",
    description:
      "Get the activity timeline for a lead, including supported CRM engagement, follow-up, task, and demo records.",
    parameters: {
      type: "object",
      properties: {
        leadId: {
          type: "string",
          description: "MongoDB ObjectId of the lead.",
        },
        limit: {
          type: "integer",
          description: "Maximum number of activity records to return.",
        },
      },
      required: ["leadId"],
      additionalProperties: false,
    },
  },
  {
    name: "getFollowUps",
    description:
      "Retrieve CRM follow-up records. Results are restricted according to the authenticated user's access.",
    parameters: {
      type: "object",
      properties: {
        leadId: {
          type: "string",
          description: "Optional MongoDB ObjectId of a lead.",
        },
        status: {
          type: "string",
          description: "Filter follow-ups by status.",
        },
        startDate: {
          type: "string",
          description: "Optional start date for the follow-up date range.",
        },
        endDate: {
          type: "string",
          description: "Optional end date for the follow-up date range.",
        },
        limit: {
          type: "integer",
          description: "Maximum number of records to return.",
        },
      },
      required: [],
      additionalProperties: false,
    },
  },
  
{
  name: "getFollowUpSummary",
  description:
    "Use this tool whenever the user asks about follow-up counts or summaries, including how many follow-ups are scheduled today, completed today, pending, overdue, or upcoming. It returns authoritative CRM follow-up statistics. Today's date is calculated using the Asia/Kolkata timezone. Do not estimate or answer follow-up counts from conversation history; always call this tool for follow-up summary questions.",
  parameters: {
    type: "object",
    properties: {},
    required: [],
    additionalProperties: false,
  },
},

];

function toOpenAITools() {
  return TOOL_DEFINITIONS.map((tool) => ({
    type: "function",
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.parameters,
    },
  }));
}

function toGeminiTools() {
  return [
    {
      functionDeclarations: TOOL_DEFINITIONS.map((tool) => ({
        name: tool.name,
        description: tool.description,
        parameters: {
          type: "OBJECT",
          properties: Object.fromEntries(
            Object.entries(tool.parameters.properties).map(
              ([key, value]) => [
                key,
                {
                  ...value,
                  type: value.type.toUpperCase(),
                },
              ]
            )
          ),
          required: tool.parameters.required,
        },
      })),
    },
  ];
}

export function getAIProviderTools(provider) {
  switch (provider) {
    case "openai":
    case "openrouter":
      return toOpenAITools();

    case "gemini":
      return toGeminiTools();

    default:
      throw new Error("Unsupported AI provider for tool definitions");
  }
}
