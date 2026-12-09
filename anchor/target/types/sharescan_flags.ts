/**
 * Program IDL in camelCase format in order to be used in JS/TS.
 *
 * Note that this is only a type helper and is not the actual IDL. The original
 * IDL can be found at `target/idl/sharescan_flags.json`.
 */
export type SharescanFlags = {
  "address": "6ZWRPxEsosgpJMrNECEbmWfcR89Tic94zs7qohbLQgDG",
  "metadata": {
    "name": "sharescanFlags",
    "version": "0.1.0",
    "spec": "0.1.0",
    "description": "ShareScan community token flags, saved on Solana"
  },
  "instructions": [
    {
      "name": "retractFlag",
      "docs": [
        "Withdraw your flag. Closes the Flag account and refunds its rent to you."
      ],
      "discriminator": [
        87,
        142,
        182,
        119,
        6,
        125,
        143,
        217
      ],
      "accounts": [
        {
          "name": "flagger",
          "writable": true,
          "signer": true,
          "relations": [
            "flag"
          ]
        },
        {
          "name": "flag",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  102,
                  108,
                  97,
                  103
                ]
              },
              {
                "kind": "account",
                "path": "flag.mint",
                "account": "flag"
              },
              {
                "kind": "account",
                "path": "flagger"
              }
            ]
          }
        },
        {
          "name": "stats",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  116,
                  97,
                  116,
                  115
                ]
              },
              {
                "kind": "account",
                "path": "flag.mint",
                "account": "flag"
              }
            ]
          }
        }
      ],
      "args": []
    },
    {
      "name": "submitFlag",
      "docs": [
        "Flag `mint` for `reason`. `source_handle` is the normalised X/Telegram",
        "handle that shared the token (lowercase, no \"@\", zero padded), or all zeros."
      ],
      "discriminator": [
        18,
        109,
        214,
        255,
        109,
        24,
        4,
        131
      ],
      "accounts": [
        {
          "name": "flagger",
          "writable": true,
          "signer": true
        },
        {
          "name": "mint"
        },
        {
          "name": "flag",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  102,
                  108,
                  97,
                  103
                ]
              },
              {
                "kind": "account",
                "path": "mint"
              },
              {
                "kind": "account",
                "path": "flagger"
              }
            ]
          }
        },
        {
          "name": "stats",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  116,
                  97,
                  116,
                  115
                ]
              },
              {
                "kind": "account",
                "path": "mint"
              }
            ]
          }
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "reason",
          "type": {
            "defined": {
              "name": "flagReason"
            }
          }
        },
        {
          "name": "sourceHandle",
          "type": {
            "array": [
              "u8",
              32
            ]
          }
        }
      ]
    }
  ],
  "accounts": [
    {
      "name": "flag",
      "discriminator": [
        156,
        221,
        153,
        134,
        84,
        147,
        165,
        54
      ]
    },
    {
      "name": "tokenFlagStats",
      "discriminator": [
        33,
        165,
        123,
        170,
        92,
        89,
        12,
        139
      ]
    }
  ],
  "events": [
    {
      "name": "flagRetracted",
      "discriminator": [
        185,
        55,
        117,
        179,
        229,
        203,
        102,
        39
      ]
    },
    {
      "name": "flagSubmitted",
      "discriminator": [
        230,
        11,
        131,
        73,
        179,
        136,
        247,
        21
      ]
    }
  ],
  "errors": [
    {
      "code": 6000,
      "name": "invalidMint",
      "msg": "The account is not an SPL Token or Token-2022 mint"
    },
    {
      "code": 6001,
      "name": "invalidHandle",
      "msg": "Source handle must be lowercase a-z, 0-9 or _, zero padded"
    },
    {
      "code": 6002,
      "name": "counterOverflow",
      "msg": "Flag counter overflowed"
    }
  ],
  "types": [
    {
      "name": "flag",
      "docs": [
        "One flag. PDA seeds: [\"flag\", mint, flagger].",
        "",
        "Field order is fixed so the indexer can filter with memcmp:",
        "discriminator 0..8, flagger 8..40, mint 40..72, reason 72,",
        "source_handle 73..105, created_at 105..113, bump 113."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "flagger",
            "type": "pubkey"
          },
          {
            "name": "mint",
            "type": "pubkey"
          },
          {
            "name": "reason",
            "type": {
              "defined": {
                "name": "flagReason"
              }
            }
          },
          {
            "name": "sourceHandle",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "createdAt",
            "type": "i64"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "flagReason",
      "docs": [
        "Why a wallet flagged a token. Order is part of the contract: the app and",
        "backend map these indexes to labels (`FLAG_REASONS` in @sharescan/sdk)."
      ],
      "type": {
        "kind": "enum",
        "variants": [
          {
            "name": "cantSell"
          },
          {
            "name": "liquidityPulled"
          },
          {
            "name": "paidShill"
          },
          {
            "name": "copycat"
          },
          {
            "name": "other"
          }
        ]
      }
    },
    {
      "name": "flagRetracted",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "flagger",
            "type": "pubkey"
          },
          {
            "name": "mint",
            "type": "pubkey"
          },
          {
            "name": "reason",
            "type": {
              "defined": {
                "name": "flagReason"
              }
            }
          }
        ]
      }
    },
    {
      "name": "flagSubmitted",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "flagger",
            "type": "pubkey"
          },
          {
            "name": "mint",
            "type": "pubkey"
          },
          {
            "name": "reason",
            "type": {
              "defined": {
                "name": "flagReason"
              }
            }
          },
          {
            "name": "sourceHandle",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "createdAt",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "tokenFlagStats",
      "docs": [
        "Running counts for one mint. PDA seeds: [\"stats\", mint]."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "mint",
            "type": "pubkey"
          },
          {
            "name": "total",
            "type": "u32"
          },
          {
            "name": "byReason",
            "docs": [
              "Indexed by FlagReason."
            ],
            "type": {
              "array": [
                "u32",
                5
              ]
            }
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    }
  ],
  "constants": [
    {
      "name": "flagSeed",
      "type": "bytes",
      "value": "[102, 108, 97, 103]"
    },
    {
      "name": "statsSeed",
      "type": "bytes",
      "value": "[115, 116, 97, 116, 115]"
    }
  ]
};
